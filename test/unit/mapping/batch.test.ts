import { NodeOperationError } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Limits } from '../../../nodes/Supatable/generated/contract';
import type { Outcome, RowEntry, RowTarget } from '../../../nodes/Supatable/helpers/batch';
import {
	eachItem,
	eachItemTogether,
	outputItems,
	sendRows,
} from '../../../nodes/Supatable/helpers/batch';
import { apiRequest } from '../../../nodes/Supatable/transport';
import type { ExecuteOptions, StubReply, StubServer } from '../../helpers/index.mts';
import { executeContext, failureOf, problemReply, startStub } from '../../helpers/index.mts';

let stub: StubServer;

beforeEach(async () => {
	stub = await startStub();
});
afterEach(async () => await stub.close());

const target: RowTarget = { method: 'POST', path: '/tables/cfg_1/rows' };
const me = (limits: Partial<Limits>): StubReply => ({
	body: { limits: { rows_per_write: 10, concurrent_requests: 10, ...limits } },
});
const written = (count: number): StubReply => ({
	status: 201,
	body: { data: Array.from({ length: count }, (_, index) => ({ index, row_id: `r${index}` })) },
});
const entriesOf = (count: number, more: Partial<RowTarget> = {}): RowEntry<object>[] =>
	Array.from({ length: count }, (_, itemIndex) => ({
		itemIndex,
		row: { fields: { n: itemIndex } },
		target: { ...target, ...more },
	}));
const contextOf = (options: ExecuteOptions = {}) =>
	executeContext({ ...stub.connection(), ...options }).context;
const goesOn = () => contextOf({ continueOnFail: true });
const writes = () => stub.requests.filter(({ path }) => path !== '/me');
const rowsOf = (index: number) =>
	(JSON.parse(writes()[index]?.body ?? '{}') as { rows: { fields: { n: number } }[] }).rows.map(
		(row) => row.fields.n,
	);
const keys = () => writes().map(({ headers }) => headers['idempotency-key']);
const refusedItems = (outcomes: Outcome<unknown>[]) =>
	outcomes.filter((outcome) => 'error' in outcome).map(({ itemIndex }) => itemIndex);
const at = (row: number) => ({
	code: 'number.invalid',
	pointer: `#/rows/${row}/fields/n`,
	detail: `Bad ${row}`,
});

describe('sendRows', () => {
	it('takes the size of a request from the plan and keeps the order', async () => {
		stub.reply(me({ rows_per_write: 4 }), written(4), written(4), written(1));
		const outcomes = await sendRows(contextOf(), entriesOf(9), { operation: 'create' });
		expect([rowsOf(0), rowsOf(1), rowsOf(2)]).toEqual([[0, 1, 2, 3], [4, 5, 6, 7], [8]]);
		expect(outcomes.map(({ itemIndex }) => itemIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
		expect(new Set(keys()).size).toBe(3);
	});

	it('does not ask for the limits for a single row', async () => {
		stub.reply(written(1));
		await sendRows(contextOf(), entriesOf(1), { operation: 'create' });
		expect(stub.requests.map(({ path }) => path)).toEqual(['/tables/cfg_1/rows']);
	});

	it('sends nothing without rows', async () => {
		expect(await sendRows(contextOf(), [], { operation: 'create' })).toEqual([]);
		expect(stub.requests).toHaveLength(0);
	});

	it('orders results by their index, not by their place in the answer', async () => {
		const data = [1, 0].map((index) => ({ index, row_id: `r${index}` }));
		stub.reply(me({}), { body: { data } });
		const outcomes = await sendRows(contextOf(), entriesOf(2), { operation: 'create' });
		expect(outcomes).toMatchObject([{ result: { row_id: 'r0' } }, { result: { row_id: 'r1' } }]);
	});

	it('sends rows of two tables apart, with different keys for equal rows', async () => {
		stub.reply(me({}), written(2), written(1));
		const [first, second, third] = entriesOf(3).map((entry) => ({ ...entry, row: { fields: {} } }));
		const other = { ...target, path: '/tables/cfg_2/rows' };
		const entries = [first, { ...second, target: other }, third] as RowEntry<object>[];
		const outcomes = await sendRows(contextOf(), entries, { operation: 'create' });
		expect(writes().map(({ path }) => path)).toEqual(['/tables/cfg_1/rows', '/tables/cfg_2/rows']);
		expect(outcomes.map(({ itemIndex }) => itemIndex)).toEqual([0, 1, 2]);
		expect(new Set(keys()).size).toBe(2);
	});

	it('gives the same keys again when n8n retries the node', async () => {
		stub.reply(me({ rows_per_write: 2 }), written(2), written(2));
		await sendRows(contextOf(), entriesOf(4), { operation: 'create' });
		stub.reply(written(2), written(2));
		await sendRows(contextOf(), entriesOf(4), { operation: 'create' });
		expect(keys().slice(2)).toEqual(keys().slice(0, 2));
	});

	it('puts shared properties next to the rows and reads other answers', async () => {
		stub.reply(me({ rows_per_delete: 500 }), { body: { deleted: ['a', 'b'], failed: [] } });
		const body = { typecast: true };
		const entries = ['a', 'b'].map((row, itemIndex) => ({
			itemIndex,
			row,
			target: { ...target, body },
		}));
		const outcomes = await sendRows(contextOf(), entries, {
			operation: 'delete',
			body: (ids) => ({ row_ids: ids }),
			size: 'rows_per_delete',
			read: (_, ids) => ids.map((id) => ({ id, deleted: true })),
		});
		expect(JSON.parse(writes()[0]?.body ?? '')).toEqual({ typecast: true, row_ids: ['a', 'b'] });
		expect(outcomes).toMatchObject([{ result: { id: 'a' } }, { result: { id: 'b' } }]);
		stub.reply(me({ rows_per_delete: 1 }), { body: {} }, problemReply('plan_limit_reached'));
		const options = {
			operation: 'delete',
			size: 'rows_per_delete',
			done: 'Deleted',
			read: () => [1],
		} as const;
		expect(
			await failureOf(sendRows(contextOf({ executionId: 'execution-2' }), entries, options)),
		).toHaveProperty(
			'description',
			expect.stringContaining('Deleted before this error: 1 of 2 rows.'),
		);
	});
});

describe('refused rows', () => {
	it('end the node with the number of the item when it must not go on', async () => {
		const refusal = problemReply('validation_failed', { errors: [at(1)] });
		stub.reply(me({ rows_per_write: 2 }), written(2), refusal);
		const error = await failureOf(sendRows(contextOf(), entriesOf(6), { operation: 'create' }));
		expect(error).toMatchObject({ context: { itemIndex: 3 } });
		expect(writes()).toHaveLength(2);
	});

	it.each(['validation_failed', 'unique_conflict', 'not_found'] as const)(
		'fail alone after %s and the rest is sent again with a new key',
		async (code) => {
			stub.reply(me({}), problemReply(code, { errors: [at(1), at(3), at(3)] }), written(3));
			const outcomes = await sendRows(goesOn(), entriesOf(5), { operation: 'create' });
			expect(refusedItems(outcomes)).toEqual([1, 3]);
			expect(rowsOf(1)).toEqual([0, 2, 4]);
			expect(new Set(keys()).size).toBe(2);
			expect(outcomes[1]).toHaveProperty('error.description', expect.stringContaining('Bad 1'));
			expect(outcomes[4]).toMatchObject({ itemIndex: 4, result: { row_id: 'r2' } });
		},
	);

	it('leave a shorter request each time until the rest is written', async () => {
		const refusals = [at(0), at(1), at(2)].map((entry) =>
			problemReply('unique_conflict', { errors: [entry] }),
		);
		stub.reply(me({}), ...refusals, written(3));
		const outcomes = await sendRows(goesOn(), entriesOf(6), { operation: 'create' });
		expect([1, 2, 3].map(rowsOf)).toEqual([
			[1, 2, 3, 4, 5],
			[1, 3, 4, 5],
			[1, 3, 5],
		]);
		expect(new Set(keys()).size).toBe(4);
		expect(refusedItems(outcomes)).toEqual([0, 2, 4]);
		expect(outcomes[2]).toHaveProperty('error.description', expect.stringContaining('Bad 1'));
		expect(outcomes[4]).toHaveProperty('error.context.itemIndex', 4);
		expect(outcomes[5]).toMatchObject({ itemIndex: 5, result: { row_id: 'r2' } });
	});

	it('end after one request for each row when every request is refused', async () => {
		stub.reply(me({}), problemReply('unique_conflict', { errors: [at(0)] }));
		const outcomes = await sendRows(goesOn(), entriesOf(4), { operation: 'create' });
		expect(writes()).toHaveLength(4);
		expect(refusedItems(outcomes)).toEqual([0, 1, 2, 3]);
	});

	it('are followed by an error of the whole request, which the rest gets', async () => {
		const refusal = problemReply('validation_failed', { errors: [at(1)] });
		stub.reply(me({}), refusal, problemReply('plan_limit_reached'));
		const outcomes = await sendRows(goesOn(), entriesOf(3), { operation: 'create' });
		expect(writes()).toHaveLength(2);
		expect(outcomes[1]).toHaveProperty('error.description', expect.stringContaining('Bad 1'));
		expect(outcomes[2]).toHaveProperty(
			'error.description',
			expect.stringContaining('plan_limit_reached'),
		);
	});

	it('are not sent again when every row was refused', async () => {
		stub.reply(me({}), problemReply('validation_failed', { errors: [at(0), at(1)] }));
		await sendRows(goesOn(), entriesOf(2), { operation: 'create' });
		expect(writes()).toHaveLength(1);
	});

	it.each([
		['no entries', undefined],
		['a pointer to another part', [{ code: 'x', pointer: '#/match_on/0', detail: 'No key' }]],
		['a row that was not sent', [at(7)]],
		['one entry without a row', [at(0), { code: 'x', detail: 'Something else' }]],
	])('all fail with %s, and the next chunk goes on', async (_, errors) => {
		stub.reply(
			me({ rows_per_write: 2 }),
			problemReply('validation_failed', { errors }),
			written(2),
		);
		const outcomes = await sendRows(goesOn(), entriesOf(4), { operation: 'create' });
		expect(refusedItems(outcomes)).toEqual([0, 1]);
		expect(writes()).toHaveLength(2);
		expect(outcomes[1]).toHaveProperty('error.context.itemIndex', 1);
	});

	it('become an error of every item when the limits cannot be read', async () => {
		stub.reply(problemReply('invalid_credential'));
		const outcomes = await sendRows(goesOn(), entriesOf(3), { operation: 'create' });
		expect(refusedItems(outcomes)).toEqual([0, 1, 2]);
		expect(writes()).toHaveLength(0);
		await expect(sendRows(contextOf(), entriesOf(3), { operation: 'x' })).rejects.toThrow();
	});

	it('also stand for a request that cannot be built', async () => {
		stub.reply(written(1));
		const wrong = { ...target, path: '/tables//rows' };
		const [first, second] = entriesOf(2) as [RowEntry<object>, RowEntry<object>];
		const outcomes = await sendRows(goesOn(), [{ ...first, target: wrong }, second], {
			operation: 'create',
		});
		expect(refusedItems(outcomes)).toEqual([0]);
	});
});

describe('one request for each item', () => {
	const items = Array.from({ length: 12 }, (_, n) => ({ n }));

	it.each([
		[2, 1],
		[1, 1],
		[5, 4],
	])('with %i places in the plan at most %i are open', async (places, most) => {
		stub.reply(me({ concurrent_requests: places }), { body: {} });
		const context = contextOf({ items });
		let open = 0;
		let highest = 0;
		const outcomes = await eachItemTogether(context, async (itemIndex) => {
			open += 1;
			highest = Math.max(highest, open);
			await apiRequest(context, { method: 'GET', path: '/usage' });
			open -= 1;
			return itemIndex * 2;
		});
		expect(highest).toBe(most);
		expect(outcomes).toEqual(items.map(({ n }) => ({ itemIndex: n, result: n * 2 })));
	});

	it('starts nothing more after an error', async () => {
		const seen: number[] = [];
		const work = (itemIndex: number) => {
			seen.push(itemIndex);
			if (itemIndex === 2) throw new Error('Broken');
		};
		const error = await failureOf(eachItem(contextOf({ items }), work));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error).toMatchObject({ message: 'Broken', context: { itemIndex: 2 } });
		expect(seen).toEqual([0, 1, 2]);
	});

	it('goes on after an error when it should', async () => {
		const context = contextOf({ items, continueOnFail: true });
		const outcomes = await eachItem(context, (itemIndex) => {
			if (itemIndex % 5 === 0) throw new Error('Broken');
			return itemIndex;
		});
		expect(refusedItems(outcomes)).toEqual([0, 5, 10]);
	});
});

describe('outputItems', () => {
	it('pairs every item, errors and several results of one item included', () => {
		const error = new NodeOperationError(contextOf().getNode(), 'Wrong', { description: 'Why' });
		const outcomes: Outcome<number>[] = [
			{ itemIndex: 2, result: 2 },
			{ itemIndex: 0, result: 0 },
			{ itemIndex: 1, error },
			{ itemIndex: 2, result: 3 },
		];
		const output = outputItems(outcomes, (n) => (n === 3 ? [{ n }, { n: 4 }] : { n }));
		expect(output).toEqual([
			{ json: { n: 0 }, pairedItem: { item: 0 } },
			{ json: { error: 'Wrong', message: 'Why' }, pairedItem: { item: 1 } },
			{ json: { n: 2 }, pairedItem: { item: 2 } },
			{ json: { n: 3 }, pairedItem: { item: 2 } },
			{ json: { n: 4 }, pairedItem: { item: 2 } },
		]);
	});
});
