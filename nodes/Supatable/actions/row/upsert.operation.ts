import type { IExecuteFunctions, INodeProperties, ResourceMapperValue } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { branch, fieldKeys, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import type { RowStatus } from '../../generated/contract';
import type { RowEntry } from '../../helpers/batch';
import { eachItem } from '../../helpers/batch';
import { mapRow, ROW_ID } from '../../helpers/mapping';
import type { OperationHandler } from '../types';
import { columns, ignoreFields, optionsWith, statusOption, typecast } from './descriptions';
import { ignoredFields, nothingToChange, writeRows, writeTarget } from './write';

export const description: INodeProperties[] = showFor(
	'row',
	['upsert'],
	[
		tableLocator,
		columns('upsert'),
		optionsWith([
			branch,
			fieldKeys,
			ignoreFields,
			{
				displayName: 'Row ID If Known',
				name: 'rowId',
				type: 'string',
				default: '',
				placeholder: 'e.g. itm_m5x1p3a70011',
				description:
					'Only when matching on fields. Change this row and do not look at those fields; items without a Row ID match on them.',
			},
			statusOption({
				displayName: 'Status If Created',
				name: 'statusIfCreated',
				description:
					'The status of a new row. Without it the table decides. A row that exists keeps its status.',
			}),
			typecast,
		]),
	],
);

/** `RowsUpsert.match_on` of the contract. */
const MAX_MATCH_FIELDS = 3;

/** Without a column to match on, every execution would create the same rows again. */
function checkMatching(ctx: IExecuteFunctions, itemIndex: number): void {
	const { matchingColumns } = ctx.getNodeParameter('columns', itemIndex) as ResourceMapperValue;
	const columnIds = matchingColumns ?? [];
	const refuse = (message: string, description: string): never => {
		throw new NodeOperationError(ctx.getNode(), message, { description, itemIndex });
	};
	if (columnIds.length === 0) {
		refuse(
			'No field to match on is chosen',
			'Choose a key field, other fields or the Row ID as the columns to match on.',
		);
	}
	if (columnIds.length > 1 && columnIds.includes(ROW_ID)) {
		refuse(
			'The Row ID cannot be matched together with fields',
			'Match on the Row ID alone. Or match on fields, and give known IDs in the option Row ID If Known.',
		);
	}
	if (columnIds.length > MAX_MATCH_FIELDS) {
		refuse(
			`Rows can be matched on up to ${MAX_MATCH_FIELDS} fields`,
			`Remove ${columnIds.length - MAX_MATCH_FIELDS} of the ${columnIds.length} columns to match on.`,
		);
	}
}

/**
 * Fields are matched by the API. With a key field two steps at once cannot make the same row twice.
 * When the Row ID is matched, it alone decides: an ID changes that row, no ID creates one.
 */
function entryOf(ctx: IExecuteFunctions, itemIndex: number): RowEntry<object> {
	checkMatching(ctx, itemIndex);
	const ignored = ignoredFields(ctx, itemIndex);
	const mapped = mapRow(ctx, itemIndex, { operation: 'upsert', ignoreFields: ignored });
	const { fields, matchOn } = mapped;
	const known = String(ctx.getNodeParameter('options.rowId', itemIndex, '') ?? '').trim();
	if (matchOn.length === 0 && known !== '') {
		throw new NodeOperationError(
			ctx.getNode(),
			'Row ID If Known can only be used when matching on fields',
			{
				description:
					'Remove Row ID If Known from Options, or choose fields to match on.',
				itemIndex,
			},
		);
	}
	const id = mapped.rowId ?? known;
	const status = ctx.getNodeParameter('options.statusIfCreated', itemIndex, '') as RowStatus | '';
	if ((id || matchOn.length > 0) && Object.keys(fields).length === 0) {
		nothingToChange(ctx, itemIndex);
	}
	if (matchOn.length > 0) {
		const body = { match_on: matchOn };
		const target = writeTarget(ctx, itemIndex, { method: 'POST', action: '/upsert', body });
		const row = id ? { id, fields } : { fields, ...(status && { status_if_created: status }) };
		return { itemIndex, row, target };
	}
	if (id) {
		const target = writeTarget(ctx, itemIndex, { method: 'PATCH' });
		return { itemIndex, row: { id, fields }, target };
	}
	const target = writeTarget(ctx, itemIndex, { method: 'POST' });
	return { itemIndex, row: { fields, ...(status && { status }) }, target };
}

export const execute: OperationHandler = async function () {
	const read = await eachItem(this, (itemIndex) => [entryOf(this, itemIndex)]);
	return await writeRows(this, 'row.upsert', read);
};
