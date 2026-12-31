import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { branch, fieldKeys, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { guardVersionOf } from '../../descriptions/read';
import type { RowChange, RowStatus } from '../../generated/contract';
import { RowStatusValues } from '../../generated/contract';
import type { RowEntry } from '../../helpers/batch';
import { eachItemTogether } from '../../helpers/batch';
import { matchFilter } from '../../helpers/filter';
import type { MappedRow } from '../../helpers/mapping';
import { mapRow } from '../../helpers/mapping';
import type { OperationHandler } from '../types';
import {
	columns,
	ifVersion,
	ignoreFields,
	optionsWith,
	statusOption,
	typecast,
	VERSION,
} from './descriptions';
import { branchQuery, findRows } from './read';
import { ignoredFields, nothingToChange, writeRows, writeTarget } from './write';

export const description: INodeProperties[] = showFor(
	'row',
	['update'],
	[
		tableLocator,
		columns('update'),
		optionsWith([
			branch,
			fieldKeys,
			ignoreFields,
			ifVersion('Change the row', 'nothing is overwritten'),
			statusOption({
				displayName: 'Status',
				name: 'status',
				description: 'The new status of the row. Without it the status stays.',
			}),
			typecast,
			{
				displayName: 'Update All Matches',
				name: 'updateAllMatches',
				type: 'boolean',
				default: false,
				description:
					'Whether to change every row that matches when you match on fields. When off, more than one match is an error for the item.',
			},
		]),
	],
);

/** IDs of the rows with the values to match on. Nothing is chosen silently when there are several. */
async function matchingIds(
	ctx: IExecuteFunctions,
	itemIndex: number,
	{ match, matchOn }: MappedRow,
): Promise<string[]> {
	const isAll = ctx.getNodeParameter('options.updateAllMatches', itemIndex, false) === true;
	const rows = await findRows(ctx, itemIndex, {
		query: {
			filter: matchFilter(match, ctx.getNode(), itemIndex),
			statuses: [...RowStatusValues],
			fields: matchOn,
		},
		qs: branchQuery(ctx, itemIndex),
		limit: isAll ? Infinity : 2,
	});
	const refuse = (message: string, hint: string): never => {
		throw new NodeOperationError(ctx.getNode(), message, { description: hint, itemIndex });
	};
	if (rows.length === 0) {
		refuse(
			'No row matches',
			'No row has these values in the fields to match on. To create it then, use Create or Update.',
		);
	}
	if (rows.length > 1 && !isAll) {
		refuse(
			'More than one row matches',
			'Match on more fields or on the Row ID, or turn on Update All Matches.',
		);
	}
	return rows.map(({ id }) => id as string);
}

async function changesOf(ctx: IExecuteFunctions, itemIndex: number): Promise<RowEntry<object>[]> {
	const ignored = ignoredFields(ctx, itemIndex);
	const mapped = mapRow(ctx, itemIndex, { operation: 'update', ignoreFields: ignored });
	const status = ctx.getNodeParameter('options.status', itemIndex, '') as RowStatus | '';
	const change: Omit<RowChange, 'id'> = {
		...(Object.keys(mapped.fields).length > 0 && { fields: mapped.fields }),
		...(status && { status }),
	};
	if (Object.keys(change).length === 0) nothingToChange(ctx, itemIndex);
	const version = guardVersionOf(ctx, itemIndex, VERSION);
	const guard = version !== undefined && { if_version: version };
	const target = writeTarget(ctx, itemIndex, { method: 'PATCH' });
	const ids = mapped.rowId ? [mapped.rowId] : await matchingIds(ctx, itemIndex, mapped);
	return ids.map((id) => ({ itemIndex, row: { id, ...change, ...guard }, target }));
}

export const execute: OperationHandler = async function () {
	const read = await eachItemTogether(this, async (itemIndex) => await changesOf(this, itemIndex));
	return await writeRows(this, 'row.update', read);
};
