import type { IDataObject, IExecuteFunctions, INode, INodeExecutionData } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import type { Limits, Problem } from '../generated/contract';
import type { ApiRequest } from '../transport';
import { checkCancelled, getLimits, idempotencyKey, isCancelled } from '../transport';
import type { ApiFailure } from '../transport/request';
import { errorOf, request } from '../transport/request';
import { apiError, entriesByRow, problemOfRow, rowIndexOf } from './errors';
import { chunkKey, recoveryKey } from './requestKeys';

type NodeError = NodeApiError | NodeOperationError;

/** What came of an input item, or of one row of it when an item changes several rows. */
export type Outcome<R> = { itemIndex: number } & ({ result: R } | { error: NodeError });

/** Everything of a request that its rows share. Rows with the same target travel together. */
export type RowTarget = Pick<ApiRequest, 'method' | 'path' | 'qs'> & {
	/** Properties next to the rows, for example `typecast` and `match_on`. */
	body?: IDataObject;
	/** The own key of the user. Only rows with the same one travel together. */
	requestKey?: string;
};

export type RowEntry<T> = { itemIndex: number; row: T; target: RowTarget };

export type SendOptions<T, R> = {
	/** Part of the idempotency key. */
	operation: string;
	/** The rows as a part of the body. Default: the list `rows`. */
	body?: (rows: T[]) => IDataObject;
	/** A size of the plan, or a number that is the same in every plan. Default: rows_per_write. */
	size?: 'rows_per_write' | 'rows_per_delete' | number;
	/** Says in an error what came of the rows before it. Default: Saved. */
	done?: string;
	/** One result for each row, in the order of the request. Default: `data` of the answer. */
	read?: (answer: IDataObject, rows: T[]) => R[];
	/** The error of a row that a successful answer says it left as it was. Default: there are none. */
	refusalOf?: (result: R, itemIndex: number) => NodeError | undefined;
};

/** Statuses of refusals that can be about single rows. Nothing of the request was written. */
const ROW_REFUSALS = [404, 409, 422];

export function nodeError(node: INode, error: unknown, itemIndex: number): NodeError {
	if (error instanceof NodeApiError || error instanceof NodeOperationError) return error;
	return new NodeOperationError(node, error instanceof Error ? error : String(error), {
		itemIndex,
	});
}

async function runWith<R>(
	ctx: IExecuteFunctions,
	slots: number,
	work: (itemIndex: number) => R | Promise<R>,
): Promise<Outcome<R>[]> {
	const { length } = ctx.getInputData();
	const outcomes: Outcome<R>[] = [];
	let next = 0;
	let failed: NodeError | undefined;
	const worker = async () => {
		while (next < length && !failed) {
			const itemIndex = next;
			next += 1;
			try {
				checkCancelled(ctx, itemIndex);
				outcomes[itemIndex] = { itemIndex, result: await work(itemIndex) };
			} catch (caught) {
				const error = nodeError(ctx.getNode(), caught, itemIndex);
				outcomes[itemIndex] = { itemIndex, error };
				if (isCancelled(ctx) || !ctx.continueOnFail()) failed ??= error;
			}
		}
	};
	await Promise.all(Array.from({ length: Math.min(slots, length) }, worker));
	if (failed) throw failed;
	return outcomes;
}

/** Does work without requests for every input item, for example reading its parameters. */
export const eachItem = async <R>(
	ctx: IExecuteFunctions,
	work: (itemIndex: number) => R | Promise<R>,
): Promise<Outcome<R>[]> => await runWith(ctx, 1, work);

/**
 * Sends requests for every input item, some at the same moment. One place of the plan stays free for
 * the other integrations of the team, so `work` must not have two requests open at once.
 */
export async function eachItemTogether<R>(
	ctx: IExecuteFunctions,
	work: (itemIndex: number) => Promise<R>,
): Promise<Outcome<R>[]> {
	if (ctx.getInputData().length < 2) return await runWith(ctx, 1, work);
	const limits = await limitsOr(ctx);
	if (limits instanceof Error) {
		return ctx.getInputData().map((_, itemIndex) => ({ itemIndex, error: limits }));
	}
	return await runWith(ctx, Math.max(1, limits.concurrent_requests - 1), work);
}

/** The limits, or their error as a value when the node goes on after errors. */
export async function limitsOr(ctx: IExecuteFunctions): Promise<Limits | NodeError> {
	if (!ctx.continueOnFail()) return await getLimits(ctx);
	try {
		return await getLimits(ctx);
	} catch (error) {
		checkCancelled(ctx, 0);
		return nodeError(ctx.getNode(), error, 0);
	}
}

const byIndex = (answer: IDataObject): IDataObject[] =>
	[...(answer.data as (IDataObject & { index: number })[])].sort(
		(one, two) => one.index - two.index,
	);

type Chunk<T> = { entries: RowEntry<T>[]; index: number };

/** Entries of one target, cut into requests. The order inside a target is kept. */
function chunksOf<T>(entries: readonly RowEntry<T>[], size: number): Chunk<T>[] {
	const targets = new Map<string, RowEntry<T>[]>();
	for (const entry of entries) {
		const key = JSON.stringify(entry.target);
		const known = targets.get(key);
		if (known) known.push(entry);
		else targets.set(key, [entry]);
	}
	return [...targets.values()].flatMap((list) =>
		Array.from({ length: Math.ceil(list.length / size) }, (_, index) => ({
			entries: list.slice(index * size, (index + 1) * size),
			index,
		})),
	);
}

/** Entries of the problem by row, or null when it is about the request as a whole. */
function refusedRows(problem: Problem, count: number) {
	const { errors = [], status } = problem;
	const isAboutRows =
		ROW_REFUSALS.includes(status) &&
		errors.length > 0 &&
		errors.every((entry) => (rowIndexOf(entry) ?? count) < count);
	return isAboutRows ? entriesByRow(problem) : null;
}

/** Says how many rows an error would hide, so that nobody sends them again. */
function withDone(error: unknown, done: string, saved: number, count: number): unknown {
	const isOurs = error instanceof NodeApiError || error instanceof NodeOperationError;
	if (!isOurs || saved === 0) return error;
	const text = `${done} before this error: ${saved} of ${count} rows.`;
	error.description = [error.description, text].filter((part) => part).join(' ');
	return error;
}

/** Sends the rows of one chunk and keeps what came of each entry. */
class ChunkSender<T, R> {
	readonly outcomes = new Map<RowEntry<T>, Outcome<R>>();

	constructor(
		private readonly ctx: IExecuteFunctions,
		private readonly options: SendOptions<T, R>,
	) {}

	async send({ entries: chunk, index }: Chunk<T>): Promise<void> {
		checkCancelled(this.ctx, chunk[0].itemIndex);
		if (!this.ctx.continueOnFail()) return await this.#request(chunk, this.#ownKey(chunk, index));
		try {
			await this.#request(chunk, this.#ownKey(chunk, index));
		} catch (error) {
			checkCancelled(this.ctx, chunk[0].itemIndex);
			for (const entry of chunk) {
				if (this.outcomes.has(entry)) continue;
				this.#fail(entry, nodeError(this.ctx.getNode(), error, entry.itemIndex));
			}
		}
	}

	#ownKey([{ target, itemIndex }]: RowEntry<T>[], index: number): string | undefined {
		if (target.requestKey === undefined) return undefined;
		return chunkKey(this.ctx, itemIndex, target.requestKey, index, 'request');
	}

	#requestOf(chunk: RowEntry<T>[], ownKey?: string): ApiRequest {
		const { target, itemIndex } = chunk[0];
		const { operation, body: bodyOf = (rows: T[]) => ({ rows }) as IDataObject } = this.options;
		const body = { ...target.body, ...bodyOf(chunk.map(({ row }) => row)) };
		const { method, path, qs } = target;
		// The first item stands for the number of the chunk, so that equal rows of two targets differ.
		const key =
			ownKey ?? idempotencyKey(this.ctx, operation, itemIndex, { method, path, qs, body });
		const itemIndexes = chunk.map((entry) => entry.itemIndex);
		return { method, path, qs, body, idempotencyKey: key, itemIndex, itemIndexes };
	}

	async #request(chunk: RowEntry<T>[], ownKey?: string): Promise<void> {
		const sent = this.#requestOf(chunk, ownKey);
		const answer = await request<IDataObject>(this.ctx, sent);
		if ('failure' in answer) {
			checkCancelled(this.ctx, sent.itemIndex);
			if (!this.ctx.continueOnFail()) {
				throw errorOf(this.ctx, answer.failure, sent);
			}
			return await this.#refused(chunk, answer.failure, ownKey);
		}
		const { read = byIndex as (answer: IDataObject) => R[], refusalOf } = this.options;
		const results = read(
			answer.body,
			chunk.map(({ row }) => row),
		);
		let refused: NodeError | undefined;
		chunk.forEach((entry, index) => {
			const { itemIndex } = entry;
			const error = refusalOf?.(results[index], itemIndex);
			refused ??= error;
			this.outcomes.set(
				entry,
				error ? { itemIndex, error } : { itemIndex, result: results[index] },
			);
		});
		// Only now, so that an error counts the rows of this request that were done.
		if (refused && !this.ctx.continueOnFail()) throw refused;
	}

	/**
	 * Rows that the API names fail on their own. The rest is sent again with its own key, as often as
	 * needed, because the API checks in stages and stops at the first conflict. It gets shorter each time.
	 */
	async #refused(chunk: RowEntry<T>[], failure: ApiFailure, ownKey?: string): Promise<void> {
		const { problem, ...context } = failure;
		const refused = refusedRows(problem, chunk.length);
		const fail = (entry: RowEntry<T>, about: Problem) => {
			const { itemIndex } = entry;
			const itemContext = { ...context, itemIndex, itemIndexes: undefined };
			this.#fail(entry, apiError(this.ctx.getNode(), about, itemContext));
		};
		if (!refused) return chunk.forEach((entry) => fail(entry, problem));
		chunk.forEach((entry, index) => {
			if (refused.has(index)) fail(entry, problemOfRow(problem, index));
		});
		const rest = chunk.filter((_, index) => !refused.has(index));
		if (rest.length === 0) return;
		const rows = rest.map(({ row }) => row);
		await this.#request(rest, ownKey === undefined ? undefined : recoveryKey(ownKey, rows));
	}

	#fail(entry: RowEntry<T>, error: NodeError): void {
		this.outcomes.set(entry, { itemIndex: entry.itemIndex, error });
	}
}

/**
 * Sends many rows in as few requests as the plan allows, one after the other, and gives one outcome
 * for each entry in the order of the entries. Without "Continue On Fail" the first refusal ends it.
 */
export async function sendRows<T, R = IDataObject>(
	ctx: IExecuteFunctions,
	entries: readonly RowEntry<T>[],
	options: SendOptions<T, R>,
): Promise<Outcome<R>[]> {
	const { size = 'rows_per_write', done = 'Saved' } = options;
	// Entries that all have targets of their own go out one by one in any plan.
	const targets = new Set(entries.map(({ target }) => JSON.stringify(target)));
	const isOfPlan = typeof size === 'string' && entries.length > targets.size;
	const limits = isOfPlan ? await limitsOr(ctx) : null;
	if (limits instanceof Error) {
		return entries.map(({ itemIndex }) => ({ itemIndex, error: limits }));
	}
	const sender = new ChunkSender<T, R>(ctx, options);
	const most = typeof size === 'string' ? (limits?.[size] ?? 1) : size;
	for (const chunk of chunksOf(entries, most)) {
		try {
			await sender.send(chunk);
		} catch (error) {
			throw withDone(error, done, resultsOf([...sender.outcomes.values()]).length, entries.length);
		}
	}
	return entries.flatMap((entry) => sender.outcomes.get(entry) ?? []);
}

/**
 * The item of an error for "Continue On Fail". n8n sends an item with only `error` and `message` to the
 * error output. It must not hold the error itself, because n8n then drops everything but its title.
 */
export function errorItem(error: NodeError, itemIndex: number): INodeExecutionData {
	const { message: title, description } = error;
	return {
		json: { error: title, ...(description && { message: description }) },
		pairedItem: { item: itemIndex },
	};
}

/** What went well, in the order of the outcomes. */
export const resultsOf = <R>(outcomes: readonly Outcome<R>[]): R[] =>
	outcomes.flatMap((outcome) => ('error' in outcome ? [] : [outcome.result]));

/** Outcomes as output, in the order of the input items. A result can become several items. */
export function outputItems<R>(
	outcomes: readonly Outcome<R>[],
	toJson: (result: R, itemIndex: number) => IDataObject | IDataObject[],
): INodeExecutionData[] {
	return [...outcomes]
		.sort((one, two) => one.itemIndex - two.itemIndex)
		.flatMap((outcome) => {
			const { itemIndex } = outcome;
			if ('error' in outcome) return [errorItem(outcome.error, itemIndex)];
			return [toJson(outcome.result, itemIndex)]
				.flat()
				.map((json) => ({ json, pairedItem: { item: itemIndex } }));
		});
}
