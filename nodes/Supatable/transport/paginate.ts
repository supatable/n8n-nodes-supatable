import type { IDataObject } from 'n8n-workflow';
import { checkCancelled } from './cancel';
import type { ApiRequest, SupatableContext } from './request';
import { errorOf, request as send } from './request';
import { operationIdOf } from './operations';
import { OPERATIONS } from '../generated/contract';

type Page<T> = { data: T[]; has_more?: boolean; next_cursor?: string | null };
type Paging = { in: 'query' | 'body'; maximum: number };

function pagingOf({ method, path }: ApiRequest): Paging | null {
	const id = operationIdOf(method, path);
	return id ? OPERATIONS[id].page : null;
}

/** Every page repeats the whole request, because a cursor belongs to exactly one filter and order. */
function pageRequest(
	request: ApiRequest,
	paging: Paging | null,
	page: { limit: number; cursor?: string },
): ApiRequest {
	if (!paging) return request;
	const limit = Math.min(page.limit, paging.maximum);
	const values = { limit, ...(page.cursor !== undefined && { cursor: page.cursor }) };
	return paging.in === 'query'
		? { ...request, qs: { ...request.qs, ...values } }
		: { ...request, body: { ...request.body, ...values } };
}

/** What tells the items of a list apart: an ID, the place in an import, or the row of a link. */
function nameOf(item: unknown): string | number | undefined {
	const { id, index, row_id: rowId } = item as { id?: unknown; index?: unknown; row_id?: unknown };
	return [id, index, rowId].find(
		(value): value is string | number => typeof value === 'string' || typeof value === 'number',
	);
}

/** Remembers what was given out, so that a list read again from its start gives nothing twice. */
class Given {
	readonly #names = new Set<string | number>();

	/** False when an item had no name, so that a repeat could not be told from a new item. */
	isComplete = true;

	fresh<T>(items: T[]): T[] {
		return items.filter((item) => {
			const name = nameOf(item);
			if (name === undefined) this.isComplete = false;
			else if (this.#names.has(name)) return false;
			else this.#names.add(name);
			return true;
		});
	}
}

/**
 * Gives the pages of a list, together at most `limit` items. A cursor that stopped working, for
 * example because the fields changed, starts the list again once.
 */
export async function* apiRequestAll<T = IDataObject>(
	ctx: SupatableContext,
	request: ApiRequest,
	limit = Infinity,
): AsyncGenerator<T[], void, undefined> {
	const paging = pagingOf(request);
	const given = new Given();
	let left = limit;
	let cursor: string | undefined;
	let canRestart = true;
	while (left > 0) {
		checkCancelled(ctx, request.itemIndex);
		const answer = await send<Page<T>>(ctx, pageRequest(request, paging, { limit, cursor }));
		checkCancelled(ctx, request.itemIndex);
		if ('failure' in answer) {
			const isOldCursor = answer.failure.problem.code === 'invalid_cursor';
			if (!isOldCursor || cursor === undefined || !canRestart || !given.isComplete) {
				throw errorOf(ctx, answer.failure, request);
			}
			canRestart = false;
			cursor = undefined;
			continue;
		}
		const { data, has_more: hasMore, next_cursor: next } = answer.body;
		const items = given.fresh(data).slice(0, left);
		left -= items.length;
		if (items.length > 0) yield items;
		if (!hasMore || !next) return;
		cursor = next;
	}
}
