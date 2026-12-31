import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { jsonParse, NodeOperationError } from 'n8n-workflow';
import { choiceOf } from '../../descriptions/choice';
import { branchIdOf, optionTextOf, tableIdOf, textListOf } from '../../descriptions/read';
import type { MaxEstimate, RowSelection, RowStatus, RunStart } from '../../generated/contract';
import { readSelection } from '../../helpers/filter';
import { apiPath } from '../../transport';
import { runFilterOf } from '../row/read';

export type RunBody = Omit<RunStart, 'row_ids'> & { row_count?: number };

/** What one input item asks for. */
export type RunRequest = {
	/** Address of the runs of the table. */
	path: string;
	qs: IDataObject;
	/** Everything that the rows of a run share. */
	body: RunBody;
	/** Each once. Undefined when the body says which rows. */
	rowIds?: string[];
	/** Undefined for an automatic key. */
	requestKey?: string;
};

function refuse(ctx: IExecuteFunctions, itemIndex: number, message: string, hint: string): never {
	throw new NodeOperationError(ctx.getNode(), message, { description: hint, itemIndex });
}

/** IDs of a list, of a list written as JSON, or of a text with commas. Each once. */
export function idsIn(value: unknown): string[] {
	const text = typeof value === 'string' ? value.trim() : value;
	const isJson = typeof text === 'string' && text.startsWith('[');
	const list = isJson ? jsonParse<unknown>(text, { fallbackValue: text }) : text;
	const parts = Array.isArray(list) ? list : String(list ?? '').split(',');
	return [...new Set(parts.map((id) => String(id ?? '').trim()))].filter((id) => id !== '');
}

function rowIdsOf(ctx: IExecuteFunctions, itemIndex: number): string[] {
	const rowIds = idsIn(ctx.getNodeParameter('rowIds', itemIndex, ''));
	if (rowIds.length > 0) return rowIds;
	const hint =
		'Map the ID of the row, choose "View or Filter" in Rows By, or choose "No Rows" for an enrichment that adds new rows.';
	return refuse(ctx, itemIndex, 'No row is chosen', hint);
}

const RUN_FILTERS = ['view', 'rules', 'json'] as const;
const WRITE_MODES = ['saved', 'fill_empty', 'overwrite', 'review_first'] as const;

function selectionOf(ctx: IExecuteFunctions, itemIndex: number): RowSelection {
	const read = (name: string, fallback: unknown): unknown =>
		ctx.getNodeParameter(name, itemIndex, fallback as object);
	choiceOf(ctx.getNode(), 'Filter By', read('filterBy', 'view'), RUN_FILTERS, {
		itemIndex,
		message: 'No filter is chosen',
		hint: 'A run needs a view or a filter so it never works on all rows by mistake.',
	});
	const search = optionTextOf(ctx, itemIndex, {
		name: 'search',
		label: 'Search',
		hint: 'Without it the run would have more rows. Give it a text, or remove the option.',
	});
	const options = read('options', {}) as { statuses?: unknown };
	const statuses = textListOf(options.statuses) as RowStatus[];
	return {
		...readSelection(
			ctx.getNode(),
			read,
			{ search, ...(statuses.length > 0 && { statuses }) },
			itemIndex,
		),
		...runFilterOf(ctx, itemIndex),
	};
}

const finiteNumber = (value: unknown): number => {
	const isText = typeof value === 'string' && value.trim() !== '';
	return typeof value === 'number' || isText ? Number(value) : NaN;
};

const ROWS_BY = ['ids', 'selection', 'none', 'count'] as const;
type RowsBy = (typeof ROWS_BY)[number];

const rowsByOf = (ctx: IExecuteFunctions, itemIndex: number, hasCount: boolean): RowsBy =>
	choiceOf(
		ctx.getNode(),
		'Rows By',
		ctx.getNodeParameter('rowsBy', itemIndex, 'ids'),
		hasCount ? ROWS_BY : ROWS_BY.slice(0, 3),
		{ itemIndex },
	);

function rowsOf(
	ctx: IExecuteFunctions,
	itemIndex: number,
	rowsBy: Exclude<RowsBy, 'none'>,
): { rowIds?: string[]; body: RunBody } {
	if (rowsBy === 'selection') return { body: { selection: selectionOf(ctx, itemIndex) } };
	if (rowsBy === 'ids') return { rowIds: rowIdsOf(ctx, itemIndex), body: {} };
	const count = finiteNumber(ctx.getNodeParameter('rowCount', itemIndex, 1));
	if (Number.isInteger(count) && count >= 1) return { body: { row_count: count } };
	const hint = 'Check the value, also when it comes from an expression.';
	return refuse(ctx, itemIndex, 'Number of Rows must be a whole number of 1 or more', hint);
}

/** Table, enrichment, fields, rows and write mode of an item. */
export function readTarget(
	ctx: IExecuteFunctions,
	itemIndex: number,
	hasCount = false,
): RunRequest {
	const path = `${apiPath`/tables/${tableIdOf(ctx, itemIndex)}`}/runs`;
	const enrichmentId = String(ctx.getNodeParameter('enrichmentId', itemIndex, '') ?? '').trim();
	const rowsBy = rowsByOf(ctx, itemIndex, hasCount);
	const qs = { branch_id: branchIdOf(ctx, itemIndex) };
	if (rowsBy === 'none') {
		const hint = 'With No Rows an enrichment is started by its name or ID. Choose one that adds new rows.';
		if (enrichmentId === '') refuse(ctx, itemIndex, 'No enrichment is chosen', hint);
		return { path, qs, body: { enrichment_id: enrichmentId } };
	}
	const fieldIds = idsIn(ctx.getNodeParameter('fieldIds', itemIndex, [])).sort();
	if (enrichmentId === '' && fieldIds.length === 0) {
		const hint = 'Choose an enrichment, the fields to fill, or both.';
		refuse(ctx, itemIndex, 'No enrichment is chosen', hint);
	}
	const mode = choiceOf(
		ctx.getNode(),
		'Write Mode',
		ctx.getNodeParameter('writeMode', itemIndex, 'saved'),
		WRITE_MODES,
		{ itemIndex },
	);
	const { rowIds, body } = rowsOf(ctx, itemIndex, rowsBy);
	return {
		path,
		qs,
		body: {
			...(enrichmentId && { enrichment_id: enrichmentId }),
			...(fieldIds.length > 0 && { field_ids: fieldIds }),
			...body,
			...(mode !== 'saved' && { write_mode: mode }),
		},
		rowIds,
	};
}

const METERS = [
	['operations', 'operations', 'Operations'],
	['aiCredits', 'ai_credits', 'AI Credits'],
	['dataCredits', 'data_credits', 'Data Credits'],
] as const;

/** A limit that is there and has no number is an error, because the run would start without it. */
export function readMaxEstimate(
	ctx: IExecuteFunctions,
	itemIndex: number,
): { max_estimate?: MaxEstimate } {
	const given = ctx.getNodeParameter('maxEstimate', itemIndex, {}) as IDataObject;
	const found = METERS.flatMap(([name, meter, label]) => {
		if (!(name in given)) return [];
		const amount = finiteNumber(given[name]);
		if (Number.isFinite(amount) && amount >= 0) return [[meter, amount] as const];
		const hint = 'Nothing was started for this item. Give it a number, or remove it.';
		return refuse(ctx, itemIndex, `The highest cost in ${label} is not a number`, hint);
	});
	return found.length > 0 ? { max_estimate: Object.fromEntries(found) } : {};
}

/** An empty text is the same as no option. */
export const readText = (
	ctx: IExecuteFunctions,
	itemIndex: number,
	name: string,
): string | undefined =>
	String(ctx.getNodeParameter(name, itemIndex, '') ?? '').trim() || undefined;
