import type { IDataObject } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { problemOf } from '../../../nodes/Supatable/helpers/errors';
import type { ApiRequest } from '../../../nodes/Supatable/transport';
import { apiRequestAll } from '../../../nodes/Supatable/transport';
import {
	executeContext,
	failureOf,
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

const page = (ids: string[], next: string | null = null): StubReply => ({
	body: { data: ids.map((id) => ({ id })), has_more: next !== null, next_cursor: next },
});

const search: ApiRequest = {
	method: 'POST',
	path: '/tables/cfg_1/rows/query',
	qs: { field_key: 'id' },
	body: { filter: { mode: 'all', rules: [] } },
};
const list: ApiRequest = { method: 'GET', path: '/workbooks', qs: { search: 'sales' } };

async function pagesOf(request: ApiRequest, limit?: number): Promise<IDataObject[][]> {
	const pages: IDataObject[][] = [];
	const { context } = executeContext(stub.connection());
	for await (const items of apiRequestAll(context, request, limit)) pages.push(items);
	return pages;
}

const idsOf = async (request: ApiRequest, limit?: number) =>
	(await pagesOf(request, limit)).flat().map((item) => item.id);

const bodies = () => stub.requests.map((item) => JSON.parse(item.body) as IDataObject);

describe('a list', () => {
	it('repeats the whole body of a search on every page', async () => {
		stub.reply(page(['a', 'b'], 'c1'), page(['c'], 'c2'), page(['d']));
		expect(await pagesOf(search)).toEqual([
			[{ id: 'a' }, { id: 'b' }],
			[{ id: 'c' }],
			[{ id: 'd' }],
		]);
		const first = { ...search.body, limit: 100 };
		expect(bodies()).toEqual([first, { ...first, cursor: 'c1' }, { ...first, cursor: 'c2' }]);
		expect(stub.requests.every((item) => item.path.endsWith('?field_key=id'))).toBe(true);
	});

	it('puts limit and cursor into the address of a GET', async () => {
		stub.reply(page(['a'], 'c 1'), page(['b']));
		expect(await idsOf(list)).toEqual(['a', 'b']);
		expect(stub.requests.map((item) => item.path)).toEqual([
			'/workbooks?search=sales&limit=100',
			'/workbooks?search=sales&limit=100&cursor=c%201',
		]);
	});

	it('goes on after a page without items', async () => {
		stub.reply(page([], 'c1'), page(['a']));
		expect(await pagesOf(search)).toEqual([[{ id: 'a' }]]);
	});

	it('ends inside a page and asks for no page it does not need', async () => {
		stub.reply(page(['a', 'b'], 'c1'), page(['c', 'd'], 'c2'), page(['e']));
		expect(await idsOf(search, 3)).toEqual(['a', 'b', 'c']);
		expect(stub.requests).toHaveLength(2);
	});

	it('makes a small limit one small request, and 0 none', async () => {
		stub.reply(page(['a', 'b'], 'c1'));
		expect(await idsOf(search, 2)).toEqual(['a', 'b']);
		expect(bodies()).toEqual([{ ...search.body, limit: 2 }]);
		expect(await idsOf(search, 0)).toEqual([]);
		expect(stub.requests).toHaveLength(1);
	});

	it('sends no limit to a list that comes in one piece', async () => {
		stub.reply({ body: { data: [{ id: 'f_1' }] } });
		expect(await idsOf({ method: 'GET', path: '/tables/cfg_1/fields' })).toEqual(['f_1']);
		expect(stub.requests[0]?.path).toBe('/tables/cfg_1/fields');
	});
});

describe('a cursor that stopped working', () => {
	it('starts the list again once and gives no item twice', async () => {
		stub.reply(
			page(['a', 'b'], 'c1'),
			problemReply('invalid_cursor'),
			page(['b', 'x', 'a'], 'c2'),
			page(['c']),
		);
		expect(await idsOf(search)).toEqual(['a', 'b', 'x', 'c']);
		expect(bodies().map((item) => item.cursor)).toEqual([undefined, 'c1', undefined, 'c2']);
	});

	it('counts the limit over both starts', async () => {
		stub.reply(page(['a', 'b'], 'c1'), problemReply('invalid_cursor'), page(['a', 'x', 'b', 'y']));
		expect(await idsOf(search, 3)).toEqual(['a', 'b', 'x']);
	});

	it('fails the second time', async () => {
		stub.reply(
			page(['a'], 'c1'),
			problemReply('invalid_cursor'),
			page(['a'], 'c2'),
			problemReply('invalid_cursor'),
		);
		expect(problemOf(await failureOf(idsOf(search)))?.code).toBe('invalid_cursor');
		expect(stub.requests).toHaveLength(4);
	});

	it('fails at once when no cursor was sent or the items have no ID', async () => {
		stub.reply(problemReply('invalid_cursor'));
		await failureOf(idsOf(search));
		expect(stub.requests).toHaveLength(1);
		const body = { data: [{ name: 'a' }], has_more: true, next_cursor: 'c1' };
		stub.reply({ body }, problemReply('invalid_cursor'), page(['a']));
		await failureOf(idsOf(search));
		expect(stub.requests).toHaveLength(3);
	});
});

it('fails with the item of its request', async () => {
	stub.reply(page(['a'], 'c1'), problemReply('not_found'));
	const error = await failureOf(idsOf({ ...search, itemIndex: 4 }));
	expect(error).toMatchObject({ httpCode: '404', context: { itemIndex: 4 } });
});

it('stops paging immediately when the execution is cancelled', async () => {
	stub.reply(page(['a'], 'c1'), page(['b']));
	const stopped = new AbortController();
	const { context } = executeContext({ ...stub.connection(), abortSignal: stopped.signal });
	const seen: unknown[] = [];
	const work = async () => {
		for await (const items of apiRequestAll(context, search)) {
			seen.push(...items);
			stopped.abort();
		}
	};
	const error = await failureOf(work());
	expect(error.message).toBe('The execution was cancelled');
	expect(seen).toEqual([{ id: 'a' }]);
	expect(stub.requests).toHaveLength(1);
});
