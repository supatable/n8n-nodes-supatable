import type { INodeParameters } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Limits } from '../../../nodes/Supatable/generated/contract';
import { problemOf } from '../../../nodes/Supatable/helpers/errors';
import type { StubReply, StubServer } from '../../helpers/index.mts';
import { failureOf, problemReply, startStub } from '../../helpers/index.mts';
import { automatic, mapper } from '../mapping/support';
import { byId, errorsOf, jsonOf, pairsOf, runRow } from './node.mts';

let stub: StubServer;

beforeEach(async () => {
	stub = await startStub();
});
afterEach(async () => await stub.close());

const TABLE = { tableId: byId('cfg_1') };
const me = (limits: Partial<Limits>): StubReply => ({
	body: { limits: { rows_per_write: 10, rows_per_delete: 500, concurrent_requests: 4, ...limits } },
});
const run = async (
	operation: string,
	parameters: INodeParameters | INodeParameters[],
	continueOnFail = false,
) => await runRow(operation, parameters, { ...stub.connection(), continueOnFail });
const sent = () => stub.requests.filter(({ path }) => path !== '/me');
const bodies = () =>
	sent().map(({ body }) => JSON.parse(body === '' ? 'null' : body) as Record<string, unknown>);
const page = (ids: string[], cursor: string | null = null): StubReply => ({
	body: { data: ids.map((id) => ({ id })), has_more: cursor !== null, next_cursor: cursor },
});
const deleted = (ids: string[], failed: string[] = []): StubReply => ({
	body: { deleted: ids, failed: failed.map((id) => ({ id, code: 'not_found' })) },
});
const deletions = (ids: string[], tableId = TABLE.tableId) =>
	ids.map((rowId) => ({ tableId, rowId }));

describe('getAll', () => {
	it('starts again once after a cursor that stopped working and gives nothing twice', async () => {
		stub.reply(
			page(['a', 'b'], 'one'),
			problemReply('invalid_cursor'),
			page(['a', 'b', 'c'], 'two'),
			page(['d']),
		);
		const outputs = await run('getAll', { ...TABLE, returnAll: true });
		expect(jsonOf(outputs)).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]);
		expect(bodies().map(({ cursor }) => cursor)).toEqual([undefined, 'one', undefined, 'two']);
	});

	it('gives up when the second list breaks as well', async () => {
		const old = problemReply('invalid_cursor');
		stub.reply(page(['a'], 'one'), old, page(['a', 'b'], 'two'), old);
		const error = await failureOf(run('getAll', { ...TABLE, returnAll: true }));
		expect(problemOf(error)?.code).toBe('invalid_cursor');
		expect(sent()).toHaveLength(4);
	});

	it('sends nothing that was not chosen', async () => {
		stub.reply(page([]));
		expect(await run('getAll', { ...TABLE, limit: 5 })).toEqual([]);
		expect(bodies()).toEqual([{ limit: 5 }]);
		expect(sent()[0]?.path).toBe('/tables/cfg_1/rows/query?field_key=name');
	});

	it('sends a number to search for as text', async () => {
		stub.reply(page([]));
		await run('getAll', { ...TABLE, options: { search: 2026 as unknown as string } });
		expect(bodies()[0]).toMatchObject({ search: '2026' });
	});

	it('refuses a chosen filter without rules, which would mean all rows', async () => {
		const error = await failureOf(run('getAll', { ...TABLE, filterBy: 'rules' }));
		expect(error.message).toBe('The filter has no rules');
		expect(stub.requests).toHaveLength(0);
	});
});

describe('delete', () => {
	it('cuts the IDs into requests by the plan', async () => {
		stub.reply(
			me({ rows_per_delete: 2 }),
			deleted(['a', 'b']),
			deleted(['c', 'd']),
			deleted(['e']),
		);
		const outputs = await run('delete', deletions(['a', 'b', 'c', 'd', 'e']));
		expect(bodies()).toEqual([
			{ row_ids: ['a', 'b'] },
			{ row_ids: ['c', 'd'] },
			{ row_ids: ['e'] },
		]);
		expect(jsonOf(outputs)[4]).toEqual({ id: 'e', deleted: true });
		expect(pairsOf(outputs)).toEqual([0, 1, 2, 3, 4]);
	});

	it('sends an ID of several items once and pairs it with each of them', async () => {
		stub.reply(me({}), deleted(['a', 'b']));
		const outputs = await run('delete', deletions(['a', 'b', ' a ']));
		expect(bodies()).toEqual([{ row_ids: ['a', 'b'] }]);
		expect(jsonOf(outputs).map(({ id }) => id)).toEqual(['a', 'b', 'a']);
		expect(pairsOf(outputs)).toEqual([0, 1, 2]);
	});

	it('stops at an unknown ID before the next request and names its item', async () => {
		stub.reply(me({ rows_per_delete: 2 }), deleted(['a'], ['b']), deleted(['c']));
		const error = await failureOf(run('delete', deletions(['a', 'b', 'c'])));
		expect(error).toMatchObject({
			message: 'This row does not exist',
			httpCode: '404',
			context: { itemIndex: 1 },
		});
		expect(sent()).toHaveLength(1);
	});

	it('goes on after it with Continue On Fail, also for a second item with the ID', async () => {
		stub.reply(me({ rows_per_delete: 2 }), deleted(['a'], ['b']), deleted(['c']));
		const outputs = await run('delete', deletions(['a', 'b', 'c', 'b']), true);
		expect(errorsOf(outputs)).toEqual([1, 3]);
		expect(pairsOf(outputs)).toEqual([0, 1, 2, 3]);
		expect(outputs[3]?.json.message).toContain('Code: not_found.');
	});

	it('never says deleted for an ID that the answer does not name', async () => {
		stub.reply(deleted([]));
		const error = await failureOf(run('delete', deletions(['a'])));
		expect(error.message).toBe('This row was not deleted');
	});

	it('keeps tables apart', async () => {
		stub.reply(deleted(['a']), deleted(['b']));
		const sets = [...deletions(['a']), ...deletions(['b'], byId('cfg_2'))];
		const outputs = await run('delete', sets);
		expect(sent().map(({ path }) => path)).toEqual([
			'/tables/cfg_1/rows/delete',
			'/tables/cfg_2/rows/delete',
		]);
		expect(pairsOf(outputs)).toEqual([0, 1]);
	});

	it.each(['', '  '])('refuses the empty ID "%s" before a request', async (rowId) => {
		const error = await failureOf(run('delete', { ...TABLE, rowId }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('The Row ID is empty');
		expect(stub.requests).toHaveLength(0);
	});
});

describe('a write is refused before a request', () => {
	const change = mapper({ id: 'a', f_n: 1 }, [], ['id']);

	it.each([[''], ['new'], [-1], [1.5], [null]])(
		'when Only If Version is %j, because the guard would be lost',
		async (ifVersion) => {
			const options = { ifVersion: ifVersion as number };
			const error = await failureOf(run('update', { ...TABLE, ...change, options }));
			expect(error.message).toBe('Only If Version must be a whole number');
			expect(stub.requests).toHaveLength(0);
		},
	);

	it('when an update has only the values that find the row', async () => {
		for (const [operation, columns] of [
			['update', mapper({ id: 'a' }, [], ['id'])],
			['update', mapper({ f_mail: 'a@example.com' }, [], ['f_mail'])],
			['upsert', mapper({ id: 'a' }, [], ['id'])],
		] as const) {
			const error = await failureOf(run(operation, { ...TABLE, ...columns }));
			expect(error.message).toBe('There is nothing to change');
		}
		expect(stub.requests).toHaveLength(0);
	});

	it('when Create or Update has nothing to match on, which would create rows again', async () => {
		const error = await failureOf(run('upsert', { ...TABLE, ...mapper({ f_n: 1 }) }));
		expect(error.message).toBe('No field to match on is chosen');
		expect(stub.requests).toHaveLength(0);
	});
});

it('a version from an expression can be text', async () => {
	stub.reply({ body: { data: [{ index: 0, row_id: 'a' }] } });
	const options = { ifVersion: ' 3 ' as unknown as number };
	await run('update', { ...TABLE, ...mapper({ id: 'a', f_n: 1 }, [], ['id']), options });
	expect(bodies()).toEqual([{ rows: [{ id: 'a', fields: { f_n: 1 }, if_version: 3 }] }]);
});

it('all lookups of an update are done before the first row is changed', async () => {
	stub.reply(me({ concurrent_requests: 2 }), page(['a']), page([]), { body: { data: [] } });
	const sets = [1, 2].map((n) => ({
		...TABLE,
		...mapper({ f_key: `k${n}`, f_n: n }, [], ['f_key']),
	}));
	const error = await failureOf(run('update', sets));
	expect(error).toMatchObject({ message: 'No row matches', context: { itemIndex: 1 } });
	expect(sent().every(({ path }) => path.includes('/rows/query'))).toBe(true);
});

it('automatic mapping reads the item and leaves out what is ignored', async () => {
	stub.reply({ body: { data: [{ index: 0, row_id: 'a' }] } });
	const parameters = { ...TABLE, ...automatic(), options: { ignoreFields: 'Score, Logo' } };
	const items = [{ Company: 'One', Score: 5, Logo: null }];
	await runRow('create', parameters, { ...stub.connection(), items });
	expect(bodies()).toEqual([{ rows: [{ fields: { Company: 'One' } }] }]);
});
