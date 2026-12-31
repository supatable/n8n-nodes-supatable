import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { branch, showFor } from '../../descriptions/common';
import {
	FIELD_NAME_HELP,
	FIELD_SETTING_TYPES,
	fieldTypeOrLink,
	newFieldSettingsByType,
} from '../../descriptions/fieldSettings';
import { linkedTableLocator, tableLocator } from '../../descriptions/locators';
import { branchIdOf, locatorId, tableIdOf } from '../../descriptions/read';
import type { CreatableFieldType, FieldCreate } from '../../generated/contract';
import { apiPath, apiRequest, idempotencyKey } from '../../transport';
import { forEachItem } from '../types';
import type { FieldSettings } from './body';
import { newFieldBody, newLinkBody } from './body';

export const description: INodeProperties[] = showFor(
	'field',
	['create'],
	[
		tableLocator,
		{
			displayName: 'Name',
			name: 'name',
			type: 'string',
			default: '',
			required: true,
			placeholder: 'e.g. Employees',
			description: `The name of the field (column), up to 200 characters. ${FIELD_NAME_HELP}.`,
		},
		fieldTypeOrLink,
		{ ...linkedTableLocator, displayOptions: { show: { type: ['relation'] } } },
		{
			displayName: 'Additional Fields',
			name: 'additionalFields',
			type: 'collection',
			placeholder: 'Add Field',
			default: {},
			options: newFieldSettingsByType,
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

function linkOf(ctx: IExecuteFunctions, itemIndex: number, settings: FieldSettings) {
	const tableId = locatorId(ctx, 'table', itemIndex, 'linkTableId');
	if (tableId) return { link: newLinkBody(tableId, settings, { node: ctx.getNode(), itemIndex }) };
	throw new NodeOperationError(ctx.getNode(), 'No linked table is chosen', {
		description: 'Choose the table whose rows can be linked.',
		itemIndex,
	});
}

/** Drops settings that n8n hides when a person switches Type, so old entries are not sent. */
function visibleSettings(type: CreatableFieldType, settings: FieldSettings): FieldSettings {
	const kept = Object.entries(settings).filter(([key]) => {
		const allowed = FIELD_SETTING_TYPES[key];
		return !allowed || allowed.includes(type);
	});
	return Object.fromEntries(kept) as FieldSettings;
}

export const execute = forEachItem(async (ctx, itemIndex) => {
	const path = apiPath`/tables/${tableIdOf(ctx, itemIndex)}/fields`;
	const branchId = branchIdOf(ctx, itemIndex);
	const settings = ctx.getNodeParameter('additionalFields', itemIndex, {}) as FieldSettings;
	const type = ctx.getNodeParameter('type', itemIndex) as CreatableFieldType;
	const visible = visibleSettings(type, settings);
	const body: FieldCreate = {
		name: ctx.getNodeParameter('name', itemIndex) as string,
		type,
		...newFieldBody(visible, { node: ctx.getNode(), itemIndex }),
		...(type === 'relation' && linkOf(ctx, itemIndex, settings)),
	};
	const field = await apiRequest(ctx, {
		method: 'POST',
		path,
		qs: { branch_id: branchId },
		body,
		idempotencyKey: idempotencyKey(ctx, 'field.create', itemIndex, { path, branchId, body }),
		itemIndex,
	});
	return [field];
});
