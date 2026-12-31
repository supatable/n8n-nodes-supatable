import type { INodeProperties } from 'n8n-workflow';
import { branch, pagination, search, showFor } from '../../descriptions/common';
import { listItems } from '../../descriptions/list';
import { tableLocator } from '../../descriptions/locators';
import { branchIdOf, optionTextOf, tableIdOf } from '../../descriptions/read';
import { apiPath } from '../../transport';
import { forEachItem } from '../types';

export const description: INodeProperties[] = showFor(
	'enrichment',
	['getAll'],
	[
		tableLocator,
		...pagination,
		{
			displayName: 'Filters',
			name: 'filters',
			type: 'collection',
			placeholder: 'Add Filter',
			default: {},
			options: [{ ...search, placeholder: 'e.g. Employee count' }],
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
	const searchText = optionTextOf(ctx, itemIndex, {
		collection: 'filters',
		name: 'search',
		label: 'Search',
		hint: 'Without it every enrichment would match. Give it a text, or remove Search from Filters.',
	});
	return await listItems(ctx, itemIndex, {
		path: apiPath`/tables/${tableIdOf(ctx, itemIndex)}/enrichments`,
		qs: {
			branch_id: branchIdOf(ctx, itemIndex),
			search: searchText,
		},
	});
});
