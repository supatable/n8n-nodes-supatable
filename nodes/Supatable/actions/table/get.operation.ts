import type { INodeProperties } from 'n8n-workflow';
import { branch, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { branchIdOf, tableIdOf } from '../../descriptions/read';
import { apiPath, apiRequest } from '../../transport';
import { forEachItem } from '../types';

export const description: INodeProperties[] = showFor(
	'table',
	['get'],
	[
		tableLocator,
		{
			displayName: 'Include Views',
			name: 'includeViews',
			type: 'boolean',
			default: true,
			description: 'Whether to add the saved views of the branch. The fields are always there.',
		},
		{
			displayName: 'Options',
			name: 'options',
			type: 'collection',
			placeholder: 'Add option',
			default: {},
			options: [branch],
		},
	],
);

export const execute = forEachItem(async (ctx, itemIndex) => {
	const hasViews = ctx.getNodeParameter('includeViews', itemIndex, true);
	const table = await apiRequest(ctx, {
		method: 'GET',
		path: apiPath`/tables/${tableIdOf(ctx, itemIndex)}`,
		qs: { branch_id: branchIdOf(ctx, itemIndex), include: hasViews ? ['views'] : [] },
		itemIndex,
	});
	return [table];
});
