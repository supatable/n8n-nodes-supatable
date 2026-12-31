import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { choiceOf } from '../../descriptions/choice';
import { branchIdOf, optionTextOf, tableIdOf, textListOf } from '../../descriptions/read';
import type { RowQuery, RowSelection, RowStatus } from '../../generated/contract';
import { eachItemTogether, outputItems } from '../../helpers/batch';
import { readSelection } from '../../helpers/filter';
import { rowQuery } from '../../helpers/mapping';
import { apiPath, apiRequestAll } from '../../transport';
import type { OperationHandler } from '../types';

/** An operation that only reads. Several input items are read at the same moment. */
export const readEachItem = (
	work: (ctx: IExecuteFunctions, itemIndex: number) => Promise<IDataObject[]>,
): OperationHandler =>
	async function () {
		const outcomes = await eachItemTogether(this, async (index) => await work(this, index));
		return outputItems(outcomes, (outputs) => outputs);
	};

export const rowsPath = (ctx: IExecuteFunctions, itemIndex: number): string =>
	apiPath`/tables/${tableIdOf(ctx, itemIndex)}/rows`;

export const branchQuery = (ctx: IExecuteFunctions, itemIndex: number): IDataObject => {
	const branchId = branchIdOf(ctx, itemIndex);
	return branchId ? { branch_id: branchId } : {};
};

/** Query of every call that gives rows back, from the options of the operation. */
export const answerQuery = (ctx: IExecuteFunctions, itemIndex: number): IDataObject =>
	rowQuery({
		branchId: branchIdOf(ctx, itemIndex),
		fieldKey: choiceOf(
			ctx.getNode(),
			'Field Keys',
			ctx.getNodeParameter('options.fieldKey', itemIndex, 'name'),
			['id', 'name'] as const,
			{ itemIndex },
		),
	});

/** The same with enrichment states and linked row IDs when they are asked for. */
export const readQuery = (ctx: IExecuteFunctions, itemIndex: number): IDataObject => {
	const include = [
		...(ctx.getNodeParameter('options.includeCellStates', itemIndex, false) === true
			? ['cell_states']
			: []),
		...(ctx.getNodeParameter('options.includeLinks', itemIndex, false) === true ? ['links'] : []),
	];
	return {
		...answerQuery(ctx, itemIndex),
		...(include.length > 0 && { include }),
	};
};

/** The fields to return. An expression can also give a single one. */
export const chosenFields = (ctx: IExecuteFunctions, itemIndex: number): string[] =>
	textListOf(ctx.getNodeParameter('options.fields', itemIndex, []));

export function rowIdOf(ctx: IExecuteFunctions, itemIndex: number): string {
	const id = String(ctx.getNodeParameter('rowId', itemIndex, '') ?? '').trim();
	if (id) return id;
	throw new NodeOperationError(ctx.getNode(), 'The Row ID is empty', {
		description: 'Enter the ID of the row, or check the expression that gives it.',
		itemIndex,
	});
}

/** An option that holds no ID is an error, because without the run all rows would match. */
export function runFilterOf(ctx: IExecuteFunctions, itemIndex: number): Pick<RowSelection, 'run'> {
	const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
	if (!('runId' in options) && !('runRows' in options)) return {};
	const id = String(options.runId ?? '').trim();
	if (!id) {
		throw new NodeOperationError(ctx.getNode(), 'The Run ID is empty', {
			description: 'Use the ID of a run, or remove Run ID and Run Rows from the options.',
			itemIndex,
		});
	}
	const rows =
		options.runRows === undefined
			? 'all'
			: choiceOf(ctx.getNode(), 'Run Rows', options.runRows, ['all', 'failed'] as const, {
					itemIndex,
				});
	return { run: { id, rows } };
}

/** Filter By, Search, Statuses and Run ID. */
export function selectionOf(ctx: IExecuteFunctions, itemIndex: number): RowSelection {
	const read = (name: string, fallback: unknown) =>
		ctx.getNodeParameter(name, itemIndex, fallback as object);
	const search = optionTextOf(ctx, itemIndex, {
		name: 'search',
		label: 'Search',
		hint: 'Without it more rows would match. Give it a text, or remove the option.',
	});
	const statuses = textListOf(
		ctx.getNodeParameter('options.statuses', itemIndex, []),
	) as RowStatus[];
	const options = {
		...(search && { search }),
		...(statuses.length > 0 && { statuses }),
	};
	return {
		...readSelection(ctx.getNode(), read, options, itemIndex),
		...runFilterOf(ctx, itemIndex),
	};
}

export async function findRows(
	ctx: IExecuteFunctions,
	itemIndex: number,
	{ query, qs, limit }: { query: RowQuery; qs: IDataObject; limit: number },
): Promise<IDataObject[]> {
	const path = `${rowsPath(ctx, itemIndex)}/query`;
	const request = { method: 'POST' as const, path, qs, body: query, itemIndex };
	const rows: IDataObject[] = [];
	for await (const page of apiRequestAll(ctx, request, limit)) {
		for (const row of page) rows.push(row);
	}
	return rows;
}
