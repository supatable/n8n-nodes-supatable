import type { IDataObject, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { pagination, search, showFor } from '../../descriptions/common';
import { listItems } from '../../descriptions/list';
import { workbookLocator } from '../../descriptions/locators';
import { locatorId, optionTextOf, textListOf } from '../../descriptions/read';
import { forEachItem } from '../types';

export const description: INodeProperties[] = showFor(
	'table',
	['getAll'],
	[
		...pagination,
		{
			displayName: 'Filters',
			name: 'filters',
			type: 'collection',
			placeholder: 'Add Filter',
			default: {},
			options: [search, { ...workbookLocator, description: 'Return only tables of this workbook' }],
		},
		{
			displayName: 'Include',
			name: 'include',
			type: 'multiOptions',
			options: [
				{ name: 'Fields', value: 'fields' },
				{ name: 'Views', value: 'views' },
			],
			default: ['fields', 'views'],
			description:
				'What to add to each table, from its default branch. Without them long lists need fewer requests.',
		},
	],
);

export const execute = forEachItem(async (ctx, itemIndex) => {
	const searchText = optionTextOf(ctx, itemIndex, {
		collection: 'filters',
		name: 'search',
		label: 'Search',
		hint: 'Without it every table would match. Give it a text, or remove Search from Filters.',
	});
	const filters = ctx.getNodeParameter('filters', itemIndex, {}) as IDataObject;
	const workbookId = locatorId(ctx, 'workbook', itemIndex, 'filters.workbookId');
	if ('workbookId' in filters && !workbookId) {
		throw new NodeOperationError(ctx.getNode(), 'Workbook is empty', {
			description:
				'Without it tables of every workbook would match. Choose a workbook, or remove it from Filters.',
			itemIndex,
		});
	}
	return await listItems(ctx, itemIndex, {
		path: '/tables',
		qs: {
			search: searchText,
			workbook_id: workbookId,
			include: textListOf(ctx.getNodeParameter('include', itemIndex, [])),
		},
	});
});
