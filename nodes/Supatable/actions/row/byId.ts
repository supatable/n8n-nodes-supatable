import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import type { Outcome, RowEntry, SendOptions } from '../../helpers/batch';
import { eachItem, outputItems, sendRows } from '../../helpers/batch';
import { apiError, readProblem } from '../../helpers/errors';
import type { ErrorCode, OperationId } from '../../generated/contract';
import { ERROR_CODES } from '../../generated/contract';
import type { OperationHandler } from '../types';
import { branchQuery, rowIdOf, rowsPath } from './read';

export type RowCall = { id: string; version?: number };
/** `refusal` is the code of the API for a row that it left as it was. */
type Done = { id: string; refusal?: string };

/** What tells Row: Delete and Row: Restore apart. */
export type RowsById = Pick<SendOptions<RowCall, Done>, 'operation' | 'size' | 'body'> & {
	/** Last part of the address, below the rows of the table. */
	action: string;
	/** The list of the answer with the rows that are done, and the word for them in the output. */
	done: 'deleted' | 'restored';
	/** The operation of the contract, for the hint of an error. */
	operationId: OperationId;
	/** Titles of refusals by their code. The code is empty for a row that the answer does not name. */
	titles: Record<string, string>;
	versionOf?: (ctx: IExecuteFunctions, itemIndex: number) => number | undefined;
};

type Entry = RowEntry<RowCall>;
type Failed = { id: string; code: string }[];

/** The API answers 200 and lists what it refused, so the error of a row is made here. */
function refusalError(ctx: IExecuteFunctions, kind: RowsById, code: string, itemIndex: number) {
	const { operationId, titles } = kind;
	const title = titles[code] ?? titles[''];
	const status = Object.prototype.hasOwnProperty.call(ERROR_CODES, code)
		? ERROR_CODES[code as ErrorCode]
		: 409;
	const problem = readProblem(status, { code, title });
	return apiError(ctx.getNode(), problem, { operationId, itemIndex });
}

const readAnswer =
	({ done }: RowsById) =>
	(answer: IDataObject, rows: RowCall[]): Done[] => {
		const changed = answer[done] as string[];
		const failed = answer.failed as Failed;
		return rows.map(({ id }) =>
			changed.includes(id)
				? { id }
				: { id, refusal: failed.find((entry) => entry.id === id)?.code ?? '' },
		);
	};

const nameOf = ({ target, row }: Entry): string => JSON.stringify([target, row.id]);

/** Sends all rows. An ID that several items have in one table and branch is sent once for all of them. */
async function sendOnce(
	ctx: IExecuteFunctions,
	kind: RowsById,
	entries: Entry[],
): Promise<Outcome<Done>[]> {
	const first = new Map<string, Entry>();
	for (const entry of entries) {
		if (!first.has(nameOf(entry))) first.set(nameOf(entry), entry);
	}
	const { operation, size, body, done } = kind;
	const unique = [...first.values()];
	const sent = await sendRows<RowCall, Done>(ctx, unique, {
		operation,
		size,
		body,
		done: done === 'deleted' ? 'Deleted' : 'Restored',
		read: readAnswer(kind),
		refusalOf: ({ refusal }, itemIndex) =>
			refusal === undefined ? undefined : refusalError(ctx, kind, refusal, itemIndex),
	});
	const outcomes = new Map(unique.map((entry, index) => [nameOf(entry), sent[index]]));
	return entries.flatMap((entry): Outcome<Done>[] => {
		const outcome = outcomes.get(nameOf(entry));
		return outcome ? [{ ...outcome, itemIndex: entry.itemIndex }] : [];
	});
}

/** Reads the row of every item. One row with two versions is an error, because one guard would be lost. */
async function readRows(ctx: IExecuteFunctions, kind: RowsById): Promise<Outcome<Entry>[]> {
	const versions = new Map<string, number | undefined>();
	return await eachItem(ctx, (itemIndex) => {
		const id = rowIdOf(ctx, itemIndex);
		const version = kind.versionOf?.(ctx, itemIndex);
		const path = `${rowsPath(ctx, itemIndex)}/${kind.action}`;
		const target = { method: 'POST' as const, path, qs: branchQuery(ctx, itemIndex) };
		const name = JSON.stringify([target, id]);
		if (versions.has(name) && versions.get(name) !== version) {
			throw new NodeOperationError(
				ctx.getNode(),
				'Another item has this row with another version',
				{
					description: 'Give each row once, or with the same version in Only If Version.',
					itemIndex,
				},
			);
		}
		versions.set(name, version);
		return { itemIndex, row: { id, ...(version !== undefined && { version }) }, target };
	});
}

/** Deletes or restores the row of each item, many in one request. */
export const changeRowsById = (kind: RowsById): OperationHandler =>
	async function () {
		const read = await readRows(this, kind);
		const outcomes: Outcome<Done>[] = read.flatMap((outcome) =>
			'error' in outcome ? [outcome] : [],
		);
		const entries = read.flatMap((outcome) => ('error' in outcome ? [] : [outcome.result]));
		outcomes.push(...(await sendOnce(this, kind, entries)));
		return outputItems(outcomes, ({ id }) => ({ id, [kind.done]: true }));
	};
