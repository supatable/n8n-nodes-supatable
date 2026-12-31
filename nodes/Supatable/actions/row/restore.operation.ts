import type { INodeProperties } from 'n8n-workflow';
import { branch, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import type { RowsRestore } from '../../generated/contract';
import type { OperationHandler } from '../types';
import { changeRowsById } from './byId';
import { optionsWith, rowId } from './descriptions';

/** `RowsRestore.row_ids` of the contract. It is no limit of a plan. */
const ROWS_PER_RESTORE = 100;

export const description: INodeProperties[] = showFor(
	'row',
	['restore'],
	[
		tableLocator,
		{
			...rowId,
			description:
				'The ID of the deleted row, which Row: Get Many Deleted returns. A row that is not deleted stays as it is.',
		},
		optionsWith([branch]),
	],
);

export const execute: OperationHandler = changeRowsById({
	operation: 'row.restore',
	operationId: 'restoreRows',
	action: 'restore',
	size: ROWS_PER_RESTORE,
	done: 'restored',
	body: (rows): RowsRestore => ({ row_ids: rows.map(({ id }) => id) }),
	titles: {
		'': 'This row was not restored',
		not_found: 'This row is not among the deleted rows',
		unique_conflict: 'Another row has the value of this row in a key field now',
		validation_failed: 'The values of this row do not fit the fields of the table any more',
	},
});
