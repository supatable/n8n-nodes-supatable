import type { INodeProperties } from 'n8n-workflow';
import { branch, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { guardVersionOf } from '../../descriptions/read';
import type { RowsDelete } from '../../generated/contract';
import type { OperationHandler } from '../types';
import type { RowCall } from './byId';
import { changeRowsById } from './byId';
import { ifVersion, optionsWith, rowId, VERSION } from './descriptions';

export const description: INodeProperties[] = showFor(
	'row',
	['delete'],
	[tableLocator, rowId, optionsWith([branch, ifVersion('Delete the row', 'the row stays')])],
);

function bodyOf(rows: RowCall[]): RowsDelete {
	const versions = rows.flatMap(({ id, version }) =>
		version === undefined ? [] : [[id, version] as const],
	);
	return {
		row_ids: rows.map(({ id }) => id),
		...(versions.length > 0 && { if_versions: Object.fromEntries(versions) }),
	};
}

export const execute: OperationHandler = changeRowsById({
	operation: 'row.delete',
	operationId: 'deleteRows',
	action: 'delete',
	size: 'rows_per_delete',
	done: 'deleted',
	body: bodyOf,
	versionOf: (ctx, itemIndex) => guardVersionOf(ctx, itemIndex, VERSION),
	titles: {
		'': 'This row was not deleted',
		not_found: 'This row does not exist',
		version_conflict: 'This row has another version and was not deleted',
	},
});
