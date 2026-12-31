import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import type { Outcome } from '../../helpers/batch';
import { apiError, entriesByRow, problemOfRow, rowIndexOf } from '../../helpers/errors';
import type { ApiRequest } from '../../transport';
import { checkCancelled, getLimits, idempotencyKey, isCancelled } from '../../transport';
import type { ApiFailure } from '../../transport/request';
import { errorOf, request } from '../../transport/request';
import { chunkKey, recoveryKey, sharedKeyError } from '../../helpers/requestKeys';
import type { RunRequest } from './requests';

type NodeError = NodeApiError | NodeOperationError;
type Asked = RunRequest & { itemIndex: number };
/** One object for all rows of a request, so that an item with several of them gets it once. */
type Result = { result: IDataObject } | { error: NodeError };
type Group = { items: Asked[]; results: Map<string, Result> };

export type GroupOptions = {
	/** Added to the address of the runs. */
	path?: string;
	/** Operation name for automatic keys. Without it the request has no key, which only a read may do. */
	operation?: string;
};

/** Stands for all rows when the body says which ones. */
const ALL = '';

const rowsOf = ({ rowIds = [ALL] }: RunRequest): string[] => rowIds;

function groupsOf(asked: readonly Asked[]): Group[] {
	const groups = new Map<string, Group>();
	for (const item of asked) {
		const { path, qs, body, requestKey, rowIds } = item;
		const name = JSON.stringify([path, qs, body, requestKey, rowIds !== undefined]);
		const known = groups.get(name);
		if (known) known.items.push(item);
		else groups.set(name, { items: [item], results: new Map() });
	}
	return [...groups.values()];
}

/** Each row once, with the first item that has it. */
function ownersOf({ items }: Group): Map<string, Asked> {
	const owners = new Map<string, Asked>();
	for (const item of items) {
		for (const id of rowsOf(item)) if (!owners.has(id)) owners.set(id, item);
	}
	return owners;
}

function chunksOf<T>(list: readonly T[], size: number): T[][] {
	return Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
		list.slice(index * size, (index + 1) * size),
	);
}

function nodeError(ctx: IExecuteFunctions, error: unknown, itemIndex: number): NodeError {
	if (error instanceof NodeApiError || error instanceof NodeOperationError) return error;
	const cause = error instanceof Error ? error : String(error);
	return new NodeOperationError(ctx.getNode(), cause, { itemIndex });
}

/** Own keys that two or more groups with different settings share. */
function sharedKeysIn(groups: readonly Group[]): Set<string> {
	const counts = new Map<string, number>();
	for (const { items } of groups) {
		const key = items[0].requestKey;
		if (key !== undefined) counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([key]) => key));
}

/**
 * Sends one request for all items with the same settings, or several when they have more rows than a
 * run can take. One group comes after the other. Nothing waits for the end of a run.
 */
export class GroupSender {
	/** Every answer once, in the order of the requests. Also there when `send` fails. */
	readonly answers: IDataObject[] = [];

	constructor(
		private readonly ctx: IExecuteFunctions,
		private readonly options: GroupOptions = {},
	) {}

	/** Gives every item the answer for its rows. Without "Continue On Fail" the first error ends it. */
	async send(read: readonly Outcome<RunRequest>[]): Promise<Outcome<IDataObject>[]> {
		const asked = read.flatMap((outcome) =>
			'error' in outcome ? [] : [{ ...outcome.result, itemIndex: outcome.itemIndex }],
		);
		const outcomes = read.flatMap((outcome) => ('error' in outcome ? [outcome] : []));
		const groups = groupsOf(asked);
		const shared = sharedKeysIn(groups);
		if (shared.size > 0 && !this.ctx.continueOnFail()) {
			const first = asked.find(({ requestKey }) => requestKey !== undefined && shared.has(requestKey));
			throw sharedKeyError(this.ctx, first?.requestKey ?? '', first?.itemIndex ?? 0);
		}
		const answered: Outcome<IDataObject>[] = [];
		for (const group of groups) {
			checkCancelled(this.ctx, group.items[0].itemIndex);
			const own = group.items[0].requestKey;
			if (own !== undefined && shared.has(own)) {
				for (const { itemIndex } of group.items) {
					answered.push({ itemIndex, error: sharedKeyError(this.ctx, own, itemIndex) });
				}
				continue;
			}
			await this.#sendGroup(group);
			for (const item of group.items) {
				const results = new Set(rowsOf(item).flatMap((id) => group.results.get(id) ?? []));
				const { itemIndex } = item;
				answered.push(...[...results].map((result) => ({ itemIndex, ...result })));
			}
		}
		return [...outcomes, ...answered];
	}

	async #sendGroup(group: Group): Promise<void> {
		const owners = ownersOf(group);
		const rowIds = [...owners.keys()];
		const own = group.items[0].requestKey;
		try {
			const size = rowIds.length > 1 ? (await getLimits(this.ctx)).rows_per_run : 1;
			const chunks = chunksOf(rowIds, size);
			const fixedKeys =
				own === undefined
					? undefined
					: chunks.map((chunk, index) => {
							const first = owners.get(chunk[0]) ?? group.items[0];
							return chunkKey(this.ctx, first.itemIndex, own, index);
						});
			for (const [index, chunk] of chunks.entries()) {
				checkCancelled(this.ctx, owners.get(chunk[0])?.itemIndex ?? group.items[0].itemIndex);
				await this.#request(group, owners, chunk, fixedKeys?.[index]);
			}
		} catch (caught) {
			const error = nodeError(this.ctx, caught, group.items[0].itemIndex);
			if (isCancelled(this.ctx) || !this.ctx.continueOnFail()) throw error;
			const missing = rowIds.filter((id) => !group.results.has(id));
			this.#settle(group, missing, { error });
		}
	}

	#requestOf(owners: Map<string, Asked>, chunk: string[], fixedKey?: string): ApiRequest {
		const items = chunk.map((id) => owners.get(id) as Asked);
		const [first] = items;
		const path = `${first.path}${this.options.path ?? ''}`;
		const body = { ...first.body, ...(first.rowIds && { row_ids: chunk }) };
		const key =
			fixedKey ??
			(this.options.operation
				? idempotencyKey(this.ctx, this.options.operation, first.itemIndex, {
						path,
						qs: first.qs,
						body,
					})
				: undefined);
		return {
			method: 'POST',
			path,
			qs: first.qs,
			body,
			idempotencyKey: key,
			itemIndex: first.itemIndex,
			itemIndexes: items.map(({ itemIndex }) => itemIndex),
		};
	}

	async #request(
		group: Group,
		owners: Map<string, Asked>,
		chunk: string[],
		fixedKey?: string,
	): Promise<void> {
		let pending = chunk;
		while (pending.length > 0) {
			checkCancelled(this.ctx, owners.get(pending[0])?.itemIndex ?? group.items[0].itemIndex);
			const key =
				fixedKey !== undefined && pending.length < chunk.length
					? recoveryKey(fixedKey, pending)
					: fixedKey;
			const call = this.#requestOf(owners, pending, key);
			const answer = await request<IDataObject>(this.ctx, call);
			if (!('failure' in answer)) {
				this.answers.push(answer.body);
				return this.#settle(group, pending, { result: answer.body });
			}
			const { failure } = answer;
			const error = errorOf(this.ctx, failure, call);
			if (isCancelled(this.ctx) || !this.ctx.continueOnFail()) throw error;
			const refused = this.#refusedRows(failure, call);
			if (!refused || refused.size === 0) return this.#settle(group, pending, { error });
			for (const [index, reason] of refused) {
				this.#settle(group, [pending[index]], { error: reason });
			}
			const next = pending.filter((_, index) => !refused.has(index));
			if (next.length >= pending.length) return this.#settle(group, pending, { error });
			pending = next;
		}
	}

	/** Errors of the rows that the API names. The others can still run. Undefined for other errors. */
	#refusedRows({ problem, ...context }: ApiFailure, { body, itemIndexes = [] }: ApiRequest) {
		const isClientRowError =
			problem.status >= 400 &&
			problem.status < 500 &&
			Array.isArray((body as { row_ids?: unknown } | undefined)?.row_ids);
		const { errors = [] } = problem;
		const isAboutRows =
			isClientRowError &&
			errors.length > 0 &&
			errors.every((entry) => (rowIndexOf(entry) ?? itemIndexes.length) < itemIndexes.length);
		if (!isAboutRows) return undefined;
		const node = this.ctx.getNode();
		const reasons = [...entriesByRow(problem).keys()].map((index) => {
			const about = { ...context, itemIndex: itemIndexes[index] };
			return [index, apiError(node, problemOfRow(problem, index), about)] as const;
		});
		return new Map(reasons);
	}

	#settle({ results }: Group, rowIds: readonly string[], result: Result): void {
		for (const id of rowIds) results.set(id, result);
	}
}
