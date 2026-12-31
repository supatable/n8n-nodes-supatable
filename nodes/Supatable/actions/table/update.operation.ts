import type { INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { tableIdOf } from '../../descriptions/read';
import type { TableUpdate } from '../../generated/contract';
import { apiPath, apiRequest } from '../../transport';
import { forEachItem } from '../types';

export const description: INodeProperties[] = showFor(
	'table',
	['update'],
	[
		tableLocator,
		{
			displayName: 'Update Fields',
			name: 'updateFields',
			type: 'collection',
			placeholder: 'Add Field',
			default: {},
			options: [
				{
					displayName: 'Description',
					name: 'description',
					type: 'string',
					default: '',
					description: 'What the table is for, up to 500 characters. Empty removes the old text.',
				},
				{
					displayName: 'Name',
					name: 'name',
					type: 'string',
					default: '',
					description:
						'The new name, up to 100 characters. It needs at least one Latin letter or digit. The names new, edit and create are reserved.',
				},
			],
		},
	],
);

export const execute = forEachItem(async (ctx, itemIndex) => {
	const path = apiPath`/tables/${tableIdOf(ctx, itemIndex)}`;
	const { name, description: text } = ctx.getNodeParameter('updateFields', itemIndex, {}) as {
		name?: string;
		description?: string;
	};
	const body: TableUpdate = {
		...(name !== undefined && { name }),
		...(text !== undefined && { description: text || null }),
	};
	if (Object.keys(body).length === 0) {
		throw new NodeOperationError(ctx.getNode(), 'There is nothing to change', {
			description: 'Add a name or a description under Update Fields.',
			itemIndex,
		});
	}
	return [await apiRequest(ctx, { method: 'PATCH', path, body, itemIndex })];
});
