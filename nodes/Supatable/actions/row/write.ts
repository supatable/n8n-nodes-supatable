import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import type { RowWriteResult } from '../../generated/contract';
import type { Outcome, RowEntry, RowTarget } from '../../helpers/batch';
import { outputItems, sendRows } from '../../helpers/batch';
import { writtenRow } from '../../helpers/mapping';
import { answerQuery, rowsPath } from './read';

/** What every write reads from its options: where the rows go and how the answer looks. */
export function writeTarget(
	ctx: IExecuteFunctions,
	itemIndex: number,
	{
		method,
		action = '',
		body = {},
	}: { method: 'POST' | 'PATCH'; action?: string; body?: IDataObject },
): RowTarget {
	const isTypecast = ctx.getNodeParameter('options.typecast', itemIndex, false) === true;
	return {
		method,
		path: `${rowsPath(ctx, itemIndex)}${action}`,
		qs: answerQuery(ctx, itemIndex),
		body: { ...body, ...(isTypecast && { typecast: true }) },
	};
}

export const ignoredFields = (ctx: IExecuteFunctions, itemIndex: number): string =>
	String(ctx.getNodeParameter('options.ignoreFields', itemIndex, '') ?? '');

export function nothingToChange(ctx: IExecuteFunctions, itemIndex: number): never {
	throw new NodeOperationError(ctx.getNode(), 'There is nothing to change', {
		description: 'Give at least one field a value besides those that find the row.',
		itemIndex,
	});
}

/** Sends the rows that could be read and gives one output for each row, errors included. */
export async function writeRows(
	ctx: IExecuteFunctions,
	operation: string,
	read: readonly Outcome<RowEntry<object>[]>[],
): Promise<INodeExecutionData[]> {
	const entries = read.flatMap((outcome) => ('error' in outcome ? [] : outcome.result));
	const refused = read.flatMap((outcome) => ('error' in outcome ? [outcome] : []));
	const written = await sendRows<object, RowWriteResult>(ctx, entries, { operation });
	return outputItems([...refused, ...written], writtenRow);
}
