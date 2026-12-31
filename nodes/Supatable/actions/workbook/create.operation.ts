import type { INodeProperties } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import type { WorkbookCreate } from '../../generated/contract';
import { apiRequest, idempotencyKey } from '../../transport';
import { forEachItem } from '../types';

export const description: INodeProperties[] = showFor(
	'workbook',
	['create'],
	[
		{
			displayName: 'Name',
			name: 'name',
			type: 'string',
			default: '',
			required: true,
			placeholder: 'e.g. Sales',
			description:
				'The name of the workbook, up to 100 characters. It needs at least one Latin letter or digit. The names new, edit and create are reserved.',
		},
		{
			displayName: 'Additional Fields',
			name: 'additionalFields',
			type: 'collection',
			placeholder: 'Add Field',
			default: {},
			options: [
				{
					displayName: 'Description',
					name: 'description',
					type: 'string',
					default: '',
					description: 'What the workbook is for, up to 10,000 characters',
				},
			],
		},
	],
);

export const execute = forEachItem(async (ctx, itemIndex) => {
	const text = ctx.getNodeParameter('additionalFields.description', itemIndex, '') as string;
	const body: WorkbookCreate = {
		name: ctx.getNodeParameter('name', itemIndex) as string,
		...(text && { description: text }),
	};
	const workbook = await apiRequest(ctx, {
		method: 'POST',
		path: '/workbooks',
		body,
		idempotencyKey: idempotencyKey(ctx, 'workbook.create', itemIndex, body),
		itemIndex,
	});
	return [workbook];
});
