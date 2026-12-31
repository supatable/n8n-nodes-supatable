import type { INodeProperties } from 'n8n-workflow';
import { branch, showFor } from '../../descriptions/common';
import { tableLocator, viewLocator } from '../../descriptions/locators';
import { guardVersionOf } from '../../descriptions/read';
import { apiPath, apiRequest } from '../../transport';
import { optionsWith } from '../row/descriptions';
import { branchQuery } from '../row/read';
import { forEachItem } from '../types';
import { ifRevision, REVISION, viewIdOf, viewsPath } from './settings';

export const description: INodeProperties[] = showFor(
	'view',
	['delete'],
	[
		tableLocator,
		{
			...viewLocator,
			required: true,
			description:
				'The view to delete, for everybody in the team. It cannot be restored. The rows of the table stay.',
		},
		optionsWith([branch, ifRevision('Delete the view')]),
	],
);

/** The API answers without a body, also when the view was deleted before. */
export const execute = forEachItem(async (ctx, itemIndex) => {
	const id = viewIdOf(ctx, itemIndex);
	const revision = guardVersionOf(ctx, itemIndex, REVISION);
	await apiRequest(ctx, {
		method: 'DELETE',
		path: `${viewsPath(ctx, itemIndex)}${apiPath`/${id}`}`,
		qs: { ...branchQuery(ctx, itemIndex), if_revision: revision },
		itemIndex,
	});
	return [{ id, deleted: true }];
});
