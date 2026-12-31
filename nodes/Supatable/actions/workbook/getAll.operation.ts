import type { INodeProperties } from 'n8n-workflow';
import { pagination, search, showFor } from '../../descriptions/common';
import { listItems } from '../../descriptions/list';
import { optionTextOf } from '../../descriptions/read';
import { forEachItem } from '../types';

export const description: INodeProperties[] = showFor(
	'workbook',
	['getAll'],
	[
		...pagination,
		{
			displayName: 'Filters',
			name: 'filters',
			type: 'collection',
			placeholder: 'Add Filter',
			default: {},
			options: [search],
		},
	],
);

export const execute = forEachItem(async (ctx, itemIndex) => {
	const searchText = optionTextOf(ctx, itemIndex, {
		collection: 'filters',
		name: 'search',
		label: 'Search',
		hint: 'Without it every workbook would match. Give it a text, or remove Search from Filters.',
	});
	return await listItems(ctx, itemIndex, {
		path: '/workbooks',
		qs: { search: searchText },
	});
});
