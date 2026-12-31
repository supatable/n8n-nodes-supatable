import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GroupSender } from '../../../nodes/Supatable/actions/run/groups';
import type { RunRequest } from '../../../nodes/Supatable/actions/run/requests';
import { withStarted } from '../../../nodes/Supatable/actions/run/started';
import type { StubServer } from '../../helpers/index.mts';
import { executeContext, failureOf, problemReply, startStub } from '../../helpers/index.mts';

let api: StubServer;

beforeEach(async () => {
	api = await startStub();
});
afterEach(async () => await api.close());

const LIMITS = { body: { limits: { rows_per_run: 2 } } };
const asked = (rowIds: string[] | undefined, more: Partial<RunRequest> = {}): RunRequest => ({
	path: '/tables/cfg_1234/runs',
	qs: {},
	body: { enrichment_id: 'flow_1' },
	rowIds,
	...more,
});

function send(requests: RunRequest[], continueOnFail = false) {
	const items = requests.map(() => ({ json: {} }));
	const { context } = executeContext({ ...api.connection(), items, continueOnFail });
	const sender = new GroupSender(context, { operation: 'run.start' });
	return {
		sender,
		work: sender.send(requests.map((result, itemIndex) => ({ itemIndex, result }))),
	};
}

const rowsSent = () =>
	api.requests
		.filter(({ method }) => method === 'POST')
		.map(({ body }) => (JSON.parse(body) as { row_ids?: string[] }).row_ids);

describe('groups of rows', () => {
	it('splits by the limit of the plan and gives each item the runs of its rows', async () => {
		api.reply(LIMITS, { body: { id: 'run_1' } }, { body: { id: 'run_2' } });
		const outcomes = await send([asked(['a']), asked(['b', 'c']), asked(['a'])]).work;
		expect(rowsSent()).toEqual([['a', 'b'], ['c']]);
		expect(outcomes).toEqual([
			{ itemIndex: 0, result: { id: 'run_1' } },
			{ itemIndex: 1, result: { id: 'run_1' } },
			{ itemIndex: 1, result: { id: 'run_2' } },
			{ itemIndex: 2, result: { id: 'run_1' } },
		]);
	});

	it('does not ask for the limit when every run has one row', async () => {
		api.reply({ body: { id: 'run_1' } });
		await send([asked(['a']), asked(['b'], { body: { enrichment_id: 'flow_2' } })]).work;
		expect(api.requests.map(({ path }) => path)).toEqual(Array(2).fill('/tables/cfg_1234/runs'));
	});

	it('starts nothing for a group whose limit is not known', async () => {
		api.reply(problemReply('role_forbidden'));
		const outcomes = await send([asked(['a']), asked(['b'])], true).work;
		expect(outcomes).toMatchObject([
			{ error: { httpCode: '403' } },
			{ error: { httpCode: '403' } },
		]);
		expect(rowsSent()).toEqual([]);
	});

	it('keeps removing named refused rows while the batch shrinks, deriving a retry key for each remaining set', async () => {
		const refused = (index: number) =>
			problemReply('not_found', {
				errors: [{ code: 'not_found', pointer: `#/row_ids/${index}`, detail: 'No such row.' }],
			});
		const limits = { body: { limits: { rows_per_run: 10 } } };
		const inputs = ['a', 'b', 'c'].map((id) => asked([id], { requestKey: 'evt-1' }));
		api.reply(limits, refused(0), refused(1), { body: { id: 'run_1' } });
		const outcomes = await send(inputs, true).work;
		expect(rowsSent()).toEqual([['a', 'b', 'c'], ['b', 'c'], ['b']]);
		const keys = api.requests
			.filter(({ method }) => method === 'POST')
			.map(({ headers }) => headers['idempotency-key']);
		expect(keys).toHaveLength(3);
		expect(keys[0]).toBe('evt-1');
		expect(new Set(keys).size).toBe(3);
		for (const key of keys) {
			expect(typeof key).toBe('string');
			expect((key as string).length).toBeLessThanOrEqual(255);
		}
		for (const derived of keys.slice(1)) {
			expect(derived).toEqual(expect.stringMatching(/^evt-1~supatable-retry-[0-9a-f]+$/));
		}
		expect(outcomes).toMatchObject([
			{ itemIndex: 0, error: { httpCode: '404' } },
			{ itemIndex: 1, result: { id: 'run_1' } },
			{ itemIndex: 2, error: { httpCode: '404' } },
		]);

		const before = api.requests.length;
		api.reply(refused(0), refused(1), { body: { id: 'run_1' } });
		await send(inputs, true).work;
		const repeated = api.requests
			.slice(before)
			.filter(({ method }) => method === 'POST')
			.map(({ headers }) => headers['idempotency-key']);
		expect(repeated).toEqual(keys);
	});

	it('does not remove rows or start again on idempotency_key_reused', async () => {
		api.reply(
			{ body: { limits: { rows_per_run: 10 } } },
			problemReply('idempotency_key_reused'),
		);
		const outcomes = await send(
			['a', 'b'].map((id) => asked([id], { requestKey: 'evt-used' })),
			true,
		).work;
		expect(rowsSent()).toEqual([['a', 'b']]);
		expect(outcomes.map((outcome) => 'error' in outcome)).toEqual([true, true]);
	});

	it('keeps the answers it had before an error', async () => {
		api.reply({ body: { id: 'run_1' } }, problemReply('insufficient_credits'));
		const { sender, work } = send([asked(['a']), asked(undefined)]);
		const error = await failureOf(work);
		expect(sender.answers).toEqual([{ id: 'run_1' }]);
		expect(withStarted(error, sender.answers)).toHaveProperty(
			'description',
			expect.stringMatching(/Code: insufficient_credits\..*Started before this error.*run_1\.$/),
		);
	});
});

describe('keys', () => {
	const keysOf = async (requests: RunRequest[], executionId = 'one') => {
		const before = api.requests.length;
		const items = requests.map(() => ({ json: {} }));
		const { context } = executeContext({ ...api.connection(), items, executionId });
		const sender = new GroupSender(context, { operation: 'run.start' });
		await sender.send(requests.map((result, itemIndex) => ({ itemIndex, result })));
		return api.requests
			.slice(before)
			.filter(({ method }) => method === 'POST')
			.map(({ headers }) => headers['idempotency-key']);
	};

	it('are the same for the same execution and content', async () => {
		api.reply(...Array(4).fill({ body: { id: 'run_1' } }));
		const [first] = await keysOf([asked(['a'])]);
		expect(await keysOf([asked(['a'])])).toEqual([first]);
		expect(await keysOf([asked(['a'])], 'two')).not.toEqual([first]);
		expect(await keysOf([asked(['b'])])).not.toEqual([first]);
	});

	it('are numbered by the part of a run when they are own', async () => {
		const run = { body: { id: 'run_1' } };
		api.reply(LIMITS, run, run);
		const keys = await keysOf([asked(['a', 'b', 'c'], { requestKey: 'order-1' })]);
		expect(keys).toEqual(['order-1', 'order-1~supatable-chunk-2']);
	});

	it('keep derived retry keys within 255 characters and deterministic', async () => {
		const refused = problemReply('not_found', {
			errors: [{ code: 'not_found', pointer: '#/row_ids/0', detail: 'No such row.' }],
		});
		const longValue = 'k'.repeat(250);
		const inputs = ['a', 'b'].map((id) => asked([id], { requestKey: longValue }));
		const run = async (readsLimits: boolean) => {
			const before = api.requests.length;
			api.reply(...(readsLimits ? [LIMITS] : []), refused, { body: { id: 'run_1' } });
			await send(inputs, true).work;
			return api.requests
				.slice(before)
				.filter(({ method }) => method === 'POST')
				.map(({ headers }) => headers['idempotency-key']);
		};
		const first = await run(true);
		expect(first).toHaveLength(2);
		expect(first[0]).toBe(longValue);
		expect(first[1]).not.toBe(longValue);
		expect(typeof first[1]).toBe('string');
		expect((first[1] as string).length).toBeLessThanOrEqual(255);
		expect(await run(false)).toEqual(first);
	});
});
