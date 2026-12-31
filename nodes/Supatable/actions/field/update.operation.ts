import type { INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { branch, showFor } from '../../descriptions/common';
import { changedFieldSettings } from '../../descriptions/fieldSettings';
import { tableLocator } from '../../descriptions/locators';
import { branchIdOf, guardVersionOf, tableIdOf } from '../../descriptions/read';
import type { FieldUpdate } from '../../generated/contract';
import { apiPath, apiRequest, idempotencyKey } from '../../transport';
import { forEachItem } from '../types';
import type { FieldSettings } from './body';
import { changedFieldBody } from './body';

export const description: INodeProperties[] = showFor(
	'field',
	['update'],
	[
		tableLocator,
		{
			displayName: 'Field Name or ID',
			name: 'fieldId',
			type: 'options',
			typeOptions: {
				loadOptionsMethod: 'getFields',
				loadOptionsDependsOn: ['tableId.value', 'options.branchId'],
			},
			default: '',
			required: true,
			description:
				'The field (column) to change. Field names are not accepted; specify a field ID (use Table: Get to find IDs). Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		},
		{
			displayName: 'Update Fields',
			name: 'updateFields',
			type: 'collection',
			placeholder: 'Add Field',
			default: {},
			options: changedFieldSettings,
		},
		{
			displayName: 'Options',
			name: 'options',
			type: 'collection',
			placeholder: 'Add option',
			default: {},
			options: [
				branch,
				{
					displayName: 'Only If Schema Version',
					name: 'ifSchemaVersion',
					type: 'number',
					typeOptions: { minValue: 0 },
					default: 0,
					description:
						'Change the field only when the table still has this schema version, which Table: Get returns',
				},
			],
		},
	],
);

export const execute = forEachItem(async (ctx, itemIndex) => {
	const fieldId = String(ctx.getNodeParameter('fieldId', itemIndex, '') ?? '').trim();
	const path = apiPath`/tables/${tableIdOf(ctx, itemIndex)}/fields/${fieldId}`;
	const branchId = branchIdOf(ctx, itemIndex);
	const settings = ctx.getNodeParameter('updateFields', itemIndex, {}) as FieldSettings;
	const changes = changedFieldBody(settings, { node: ctx.getNode(), itemIndex });
	if (Object.keys(changes).length === 0) {
		throw new NodeOperationError(ctx.getNode(), 'There is nothing to change', {
			description: 'Add at least one entry under Update Fields.',
			itemIndex,
		});
	}
	const version = guardVersionOf(ctx, itemIndex, {
		name: 'ifSchemaVersion',
		label: 'Only If Schema Version',
		source: '"schema_version" of the table you read before',
	});
	const body: FieldUpdate = {
		...changes,
		...(version !== undefined && { if_schema_version: version }),
	};
	const field = await apiRequest(ctx, {
		method: 'PATCH',
		path,
		qs: { branch_id: branchId },
		body,
		idempotencyKey: idempotencyKey(ctx, 'field.update', itemIndex, { path, branchId, body }),
		itemIndex,
	});
	return [field];
});
