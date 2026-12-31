import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OUT_OF_TIME, problemOf } from '../../../nodes/Supatable/helpers/errors';
import type { ApiRequest } from '../../../nodes/Supatable/transport';
import { apiRequest, WaitClock } from '../../../nodes/Supatable/transport';
import { request as sendRequest } from '../../../nodes/Supatable/transport/request';
import { patientPause, pauseBefore } from '../../../nodes/Supatable/transport/retry';
import {
	executeContext,
	failureOf,
	pauses,
	problem,
	problemReply,
	startStub,
	type StubReply,
	type StubServer,
} from '../../helpers/index.mts';

let stub: StubServer;

beforeEach(async () => {
	stub = await startStub();
});
afterEach(async () => await stub.close());

const read: ApiRequest = { method: 'GET', path: '/me' };
const query: ApiRequest = { method: 'POST', path: '/tables/cfg_1/rows/query', body: { limit: 5 } };
const remove: ApiRequest = { method: 'DELETE', path: '/tables/cfg_1/rows/itm_1' };
const create: ApiRequest = { method: 'POST', path: '/tables/cfg_1/rows', body: { rows: [] } };
const start: ApiRequest = { method: 'POST', path: '/tables/cfg_1/runs', body: { row_ids: ['a'] } };
const test: ApiRequest = { method: 'POST', path: '/webhooks/whk_1/test' };

const send = async (request: ApiRequest, connection = stub.connection()) =>
	await apiRequest(executeContext(connection).context, request);

const passing: [string, StubReply][] = [
	['429 rate_limited', problemReply('rate_limited', {}, 1)],
	['429 concurrent_request_limit', problemReply('concurrent_request_limit', {}, 1)],
	['409 idempotency_in_progress', problemReply('idempotency_in_progress', { retryable: true }, 1)],
	['409 concurrent_run_limit', problemReply('concurrent_run_limit', { retryable: true }, 1)],
	['500', problemReply('internal_error')],
	['502', problemReply('region_unavailable')],
	['503', problemReply('temporarily_unavailable', {}, 1)],
	['504 of something in between', { status: 504, body: '<html></html>' }],
	['a closed connection', 'drop'],
];

describe.each(passing)('after %s', (_name, reply) => {
	it.each([
		['a read', read],
		['a search, which is a POST', query],
		['a delete, which is the same twice', remove],
		['a change with a key', { ...create, idempotencyKey: 'key-1' }],
		['a start with a key', { ...start, idempotencyKey: 'key-1' }],
	])('repeats %s', async (_kind, request) => {
		stub.reply(reply, { body: { ok: true } });
		expect(await send(request)).toEqual({ ok: true });
		expect(stub.requests).toHaveLength(2);
		const [first, second] = stub.requests;
		expect(second?.headers['idempotency-key']).toBe(first?.headers['idempotency-key']);
		expect(second?.body).toBe(first?.body);
	});

	it.each([
		['a change without a key', create],
		['a start without a key', start],
		['a call that has no key at all', test],
	])('sends %s only once', async (_kind, request) => {
		stub.reply(reply, { body: { ok: true } });
		await failureOf(send(request));
		expect(stub.requests).toHaveLength(1);
		expect(pauses()).toEqual([]);
	});
});

describe('the pause', () => {
	it('is what the API asks for', async () => {
		stub.reply(problemReply('rate_limited', {}, 37), { body: {} });
		await send(read);
		expect(pauses()).toEqual([37_000]);
	});

	it('grows when the API does not say, and ends after 3 repeats', async () => {
		stub.reply(problemReply('region_unavailable'));
		const error = await failureOf(send(read));
		expect(stub.requests).toHaveLength(4);
		expect(pauses()).toEqual([1_000, 2_000, 4_000]);
		expect(error).toMatchObject({ httpCode: '502' });
		expect(problemOf(error)?.code).toBe('region_unavailable');
		expect((error as { description?: string }).description).toContain('Sent 4 times.');
	});

	it('can be 60 seconds', async () => {
		stub.reply(problemReply('rate_limited', {}, 60), { body: {} });
		await send(read);
		expect(pauses()).toEqual([60_000]);
	});

	it('is never longer than 60 seconds: the step fails instead of asking too early', async () => {
		stub.reply(problemReply('rate_limited', {}, 61));
		await failureOf(send(read));
		expect(stub.requests).toHaveLength(1);
		expect(pauses()).toEqual([]);
	});
});

it('repeats a read that gets no answer in time', async () => {
	stub.reply('silent', { body: { ok: true } });
	expect(await send(read, { ...stub.connection(), timeout: 1_000 })).toEqual({ ok: true });
	expect(stub.requests).toHaveLength(2);
});

it('sends a start without a key only once when it gets no answer in time', async () => {
	stub.reply('silent', { body: { ok: true } });
	const error = await failureOf(send(start, { ...stub.connection(), timeout: 1_000 }));
	expect(error.message).toBe('Supatable did not answer');
	expect(stub.requests).toHaveLength(1);
});

it('does not repeat a request of an execution that was stopped', async () => {
	stub.reply('silent');
	const stopped = new AbortController();
	const work = failureOf(send(read, { ...stub.connection(), abortSignal: stopped.signal }));
	try {
		await expect.poll(() => stub.requests.length).toBe(1);
	} finally {
		stopped.abort();
		await work.catch(() => {});
	}
	const error = await work;
	expect(error.message).toBe('The execution was cancelled');
	expect(stub.requests).toHaveLength(1);
	expect(pauses()).toEqual([]);
});

it('refuses a transient retry that exceeds the remaining WaitClock budget or maxPauseMs', async () => {
	expect(pauseBefore(1, problem('rate_limited'), { isSafe: true, retryAfter: 10, left: 4_000 })).toBeNull();
	expect(pauseBefore(1, problem('rate_limited'), { isSafe: true, retryAfter: 4, left: 4_000 })).toBeNull();
	expect(pauseBefore(1, problem('rate_limited'), { isSafe: true, retryAfter: 3, left: 4_000 })).toBe(3_000);
	expect(
		pauseBefore(1, problem('rate_limited'), {
			isSafe: true,
			retryAfter: 5,
			left: 8_000,
			maxPauseMs: 2_000,
		}),
	).toBeNull();
	stub.reply(problemReply('rate_limited', {}, 10), { body: { ok: true } });
	const error = await failureOf(send({ ...read, clock: new WaitClock(4_000) }));
	expect(problemOf(error)?.code).toBe('rate_limited');
	expect(stub.requests).toHaveLength(1);
	expect(pauses()).toEqual([]);

	stub.reply(problemReply('region_unavailable'));
	const short = await failureOf(
		send({ ...read, clock: new WaitClock(8_000), maxPauseMs: 2_000 }),
	);
	expect(problemOf(short)?.code).toBe('region_unavailable');
	expect(pauses()).toEqual([1_000, 2_000]);
});

it('believes the API when it says that a repeat is useless', async () => {
	stub.reply(problemReply('internal_error', { retryable: false }));
	await failureOf(send(read));
	expect(stub.requests).toHaveLength(1);
});

describe('a start that was lost before its last attempt', () => {
	const keyed = { ...start, idempotencyKey: 'k' };
	const lost = problemReply('region_unavailable');

	it('stays in doubt when the last attempt was only told to wait', async () => {
		stub.reply(lost, problemReply('rate_limited', {}, 61));
		const { description } = (await failureOf(send(keyed))) as Error & { description: string };
		expect(description).toContain('The run may have started.');
	});

	it('is settled by a final refusal to the same key', async () => {
		stub.reply(lost, problemReply('insufficient_credits'));
		const { description } = (await failureOf(send(keyed))) as Error & { description: string };
		expect(description).not.toContain('may have started');
	});

	it('stays in doubt when the last attempt found no connection', async () => {
		stub.reply(lost);
		const connection = stub.connection();
		const { context } = executeContext(connection);
		const call = context.helpers.httpRequestWithAuthentication;
		let calls = 0;
		context.helpers.httpRequestWithAuthentication = async function (this, ...given) {
			calls += 1;
			if (calls > 1) throw Object.assign(new Error('refused'), { code: 'ECONNREFUSED' });
			return await call.apply(this, given);
		};
		const error = await failureOf(apiRequest(context, keyed));
		expect(problemOf(error)?.code).toBe('no_connection');
		expect(calls).toBe(4);
		expect(error).toHaveProperty('description', expect.stringContaining('may have started'));
	});
});

it('checks patience cancellation after a non-patient 429 retry pause', async () => {
	stub.reply(problemReply('rate_limited', {}, 2), { body: { ok: true } });
	let checks = 0;
	const { context } = executeContext(stub.connection());
	const error = await failureOf(
		apiRequest(context, {
			...create,
			idempotencyKey: 'k-cancel',
			patience: {
				code: 'import_in_progress',
				seconds: 60,
				check: () => {
					checks += 1;
					if (checks >= 2) throw new Error('cancelled after sleep');
				},
			},
		}),
	);
	expect(error.message).toBe('cancelled after sleep');
	expect(stub.requests).toHaveLength(1);
	expect(pauses()).toEqual([2_000]);
});

describe('when the wait clock runs out', () => {
	const importStart: ApiRequest = {
		method: 'POST',
		path: '/tables/cfg_1/imports',
		body: { rows: [] },
		idempotencyKey: 'imp-1',
	};
	const busyProblem = problem('import_in_progress', { retryable: true });

	it('returns null from patientPause when the pause equals or exceeds the time left', () => {
		expect(patientPause(1, busyProblem, { isSafe: true, retryAfter: 10, left: 10_000 })).toBeNull();
		expect(patientPause(1, busyProblem, { isSafe: true, retryAfter: 10, left: 9_999 })).toBeNull();
		expect(patientPause(1, busyProblem, { isSafe: true, retryAfter: 10, left: 10_001 })).toBe(
			10_000,
		);
		expect(
			patientPause(1, busyProblem, { isSafe: true, retryAfter: undefined, left: 1_000 }),
		).toBeNull();
		expect(
			patientPause(2, busyProblem, { isSafe: true, retryAfter: undefined, left: 1_500 }),
		).toBeNull();
		expect(
			patientPause(4, busyProblem, { isSafe: true, retryAfter: undefined, left: 10_000 }),
		).toBeNull();
		expect(
			patientPause(4, busyProblem, { isSafe: true, retryAfter: undefined, left: 10_001 }),
		).toBe(10_000);
	});

	it('stops with the last 409 when Retry-After equals the time left', async () => {
		stub.reply(problemReply('import_in_progress', { retryable: true }, 10));
		const clock = new WaitClock(30_000);
		const error = await failureOf(
			send({
				...importStart,
				clock,
				patience: { code: 'import_in_progress', seconds: 30, check: () => {}, clock },
			}),
		);
		expect(stub.requests).toHaveLength(3);
		expect(pauses()).toEqual([10_000, 10_000]);
		expect(error).toMatchObject({ httpCode: '409' });
		expect(problemOf(error)).toMatchObject({ status: 409, code: 'import_in_progress' });
		expect(error.description).toContain('Nothing was started');
		expect(error.description).toContain('Code: import_in_progress.');
		expect(error.description).toContain('Sent 3 times.');
		expect(error.description).not.toContain('may have started');
		expect(error.description).not.toContain('ECONNABORTED');
	});

	it('stops with the last 409 when the backoff without Retry-After equals the time left', async () => {
		stub.reply(problemReply('import_in_progress', { retryable: true }));
		const clock = new WaitClock(3_000);
		const error = await failureOf(
			send({
				...importStart,
				clock,
				patience: { code: 'import_in_progress', seconds: 3, check: () => {}, clock },
			}),
		);
		expect(stub.requests).toHaveLength(2);
		expect(pauses()).toEqual([1_000]);
		expect(error).toMatchObject({ httpCode: '409' });
		expect(problemOf(error)).toMatchObject({ status: 409, code: 'import_in_progress' });
		expect(error.description).toContain('Nothing was started');
		expect(error.description).toContain('Code: import_in_progress.');
		expect(error.description).toContain('Sent 2 times.');
		expect(error.description).not.toContain('may have started');
	});

	it('keeps doubt and the last 409 after a lost answer when time runs out', async () => {
		stub.reply('drop', problemReply('import_in_progress', { retryable: true }, 10));
		const clock = new WaitClock(11_000);
		const error = await failureOf(
			send({
				...importStart,
				clock,
				patience: { code: 'import_in_progress', seconds: 11, check: () => {}, clock },
			}),
		);
		expect(stub.requests).toHaveLength(2);
		expect(pauses()).toEqual([1_000]);
		expect(error).toMatchObject({ httpCode: '409' });
		expect(problemOf(error)).toMatchObject({ status: 409, code: 'import_in_progress' });
		expect(error.description).toContain('The import may have started.');
		expect(error.description).toContain('Code: import_in_progress.');
		expect(error.description).toContain('Sent 2 times.');
		expect(error.description).not.toContain('Nothing was started');
	});

	it('returns the last answer with wasLost when the clock reaches 0 before the next try', async () => {
		stub.reply('drop', problemReply('import_in_progress', { retryable: true }, 5));
		const clock = new WaitClock(15_000);
		const call: ApiRequest = {
			...importStart,
			clock,
			patience: {
				code: 'import_in_progress',
				seconds: 15,
				check: () => {
					if (stub.requests.length === 2) clock.spend(clock.leftMs);
				},
				clock,
			},
		};
		const answer = await sendRequest(executeContext(stub.connection()).context, call);
		expect(answer).toMatchObject({
			failure: {
				problem: { status: 409, code: 'import_in_progress' },
				attempts: 2,
				wasLost: true,
				outOfTime: true,
			},
		});
		expect(stub.requests).toHaveLength(2);
		expect(pauses()).toEqual([1_000, 5_000]);

		stub.requests.length = 0;
		stub.reply('drop', problemReply('import_in_progress', { retryable: true }, 5));
		const secondClock = new WaitClock(15_000);
		const error = await failureOf(
			send({
				...importStart,
				clock: secondClock,
				patience: {
					code: 'import_in_progress',
					seconds: 15,
					check: () => {
						if (stub.requests.length === 2) secondClock.spend(secondClock.leftMs);
					},
					clock: secondClock,
				},
			}),
		);
		expect(error).toMatchObject({ httpCode: '409' });
		expect(problemOf(error)).toMatchObject({ status: 409, code: 'import_in_progress' });
		expect(error.description).toContain('The import may have started.');
		expect(error.description).toContain('Code: import_in_progress.');
		expect(error.description).toContain('Sent 2 times.');
		expect(error.description).not.toContain('Nothing was started');
	});

	it('reports status and code of the last real answer when a different error precedes timeout', async () => {
		stub.reply(problemReply('region_unavailable'), problemReply('rate_limited', {}, 10));
		const clock = new WaitClock(5_000);
		const error = await failureOf(send({ ...start, idempotencyKey: 'k-last', clock }));
		expect(stub.requests).toHaveLength(2);
		expect(pauses()).toEqual([1_000]);
		expect(error).toMatchObject({ httpCode: '429' });
		expect(problemOf(error)).toMatchObject({ status: 429, code: 'rate_limited' });
		expect(error.description).toContain('Code: rate_limited.');
		expect(error.description).toContain('The run may have started.');
		expect(error.description).toContain('Sent 2 times.');
	});

	it('says that time ran out before this request could be sent when the clock starts at 0', async () => {
		const clock = new WaitClock(0);
		const call: ApiRequest = { ...importStart, clock };
		const answer = await sendRequest(executeContext(stub.connection()).context, call);
		expect(answer).toMatchObject({
			failure: {
				problem: { status: 0, code: OUT_OF_TIME },
				attempts: 0,
				wasLost: false,
				outOfTime: true,
			},
		});
		const error = await failureOf(send(call));
		expect(stub.requests).toHaveLength(0);
		expect(pauses()).toEqual([]);
		expect(error).toMatchObject({ httpCode: null, message: 'The request was not sent' });
		expect(problemOf(error)).toMatchObject({ status: 0, code: OUT_OF_TIME });
		expect(error.description).toContain('The time ran out before this request could be sent.');
		expect(error.description).not.toContain('may have started');
		expect(error.description).not.toContain('Sent 0 times');
		expect(error.description).not.toContain('ECONNABORTED');
	});
});
