import type {
	IDataObject,
	ILoadOptionsFunctions,
	INodeListSearchItems,
	INodeListSearchResult,
} from 'n8n-workflow';
import { currentTable } from '../descriptions/read';
import type { Me, TableList, ViewList, WorkbookList } from '../generated/contract';
import { apiPath, apiRequest } from '../transport';
import { uniqueNames } from './labels';

const PAGE_SIZE = 100;
/** The longest text the API searches for. */
const MAX_SEARCH = 200;

type Page = { has_more: boolean; next_cursor: string | null };

const pageQuery = (filter?: string, cursor?: string): IDataObject => ({
	search: filter?.trim().slice(0, MAX_SEARCH),
	limit: PAGE_SIZE,
	cursor,
});

const result = (results: INodeListSearchItems[], page: Page): INodeListSearchResult => ({
	results,
	...(page.has_more && page.next_cursor && { paginationToken: page.next_cursor }),
});

/** Start of every address of a table, for the link next to a chosen item. */
async function tableAddress(ctx: ILoadOptionsFunctions): Promise<(tableId: string) => string> {
	const { team } = await apiRequest<Me>(ctx, { method: 'GET', path: '/me' });
	return (tableId) => `${team.console_url}/configs/${encodeURIComponent(tableId)}/items`;
}

async function searchWorkbooks(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const qs = pageQuery(filter, paginationToken);
	const page = await apiRequest<WorkbookList>(this, { method: 'GET', path: '/workbooks', qs });
	const addressOf = await tableAddress(this);
	const items = page.data.map(({ id, name, tables: [first] }) => ({
		name,
		value: id,
		...(first && { url: `${addressOf(first.id)}?workbook=${encodeURIComponent(id)}` }),
	}));
	return result(uniqueNames(items, Boolean(paginationToken) || page.has_more), page);
}

async function searchTables(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const qs = pageQuery(filter, paginationToken);
	const page = await apiRequest<TableList>(this, { method: 'GET', path: '/tables', qs });
	const addressOf = await tableAddress(this);
	const items = page.data.map(({ id, name }) => ({ name, value: id, url: addressOf(id) }));
	return result(uniqueNames(items, Boolean(paginationToken) || page.has_more), page);
}

/** The API gives all views at once and has no search for them. */
async function searchViews(
	this: ILoadOptionsFunctions,
	filter = '',
): Promise<INodeListSearchResult> {
	const { tableId, branchId } = currentTable(this);
	const path = apiPath`/tables/${tableId}/views`;
	const qs = { branch_id: branchId };
	const { data } = await apiRequest<ViewList>(this, { method: 'GET', path, qs });
	const text = filter.trim().toLowerCase();
	const found = data.filter(({ name }) => name.toLowerCase().includes(text));
	if (found.length === 0) return { results: [] };
	const address = (await tableAddress(this))(tableId);
	const branch = branchId ? `&branchId=${encodeURIComponent(branchId)}` : '';
	return {
		results: uniqueNames(
			found.map(({ id, name, usable }) => ({
				name: usable ? name : `${name} (needs repair in Supatable)`,
				value: id,
				url: `${address}?view=${encodeURIComponent(id)}${branch}`,
			})),
		),
	};
}

export const listSearch = { searchWorkbooks, searchTables, searchViews };
