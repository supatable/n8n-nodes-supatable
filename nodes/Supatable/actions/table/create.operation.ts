import type { IDataObject, INode, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import {
	FIELD_NAME_HELP,
	FIELD_SETTING_TYPES,
	fieldType,
	newFieldSettings,
} from '../../descriptions/fieldSettings';
import { workbookLocator } from '../../descriptions/locators';
import { locatorId } from '../../descriptions/read';
import type { FieldCreateWithKey, TableCreate, WritableFieldType } from '../../generated/contract';
import { apiRequest, idempotencyKey } from '../../transport';
import type { ErrorPlace, FieldSettings } from '../field/body';
import { newFieldBody } from '../field/body';
import { forEachItem } from '../types';

const tableFields: INodeProperties = {
	displayName: 'Fields',
	name: 'tableFields',
	type: 'fixedCollection',
	typeOptions: { multipleValues: true, sortable: true },
	placeholder: 'Add Field',
	default: {},
	description: 'The fields (columns) of the table, up to 49. Field: Create adds more later.',
	options: [
		{
			displayName: 'Field',
			name: 'values',
			values: [
				{
					displayName: 'Name',
					name: 'name',
					type: 'string',
					default: '',
					required: true,
					placeholder: 'e.g. Website',
					description: `Up to 200 characters. ${FIELD_NAME_HELP}.`,
				},
				fieldType,
				{
					displayName: 'Key Field',
					name: 'isKey',
					type: 'boolean',
					displayOptions: { show: { type: ['boolean', 'select', 'text', 'url'] } },
					default: false,
					description:
						'Whether values are unique, so that Row: Create or Update can match on this field. Up to 3 fields of type Select, Text, URL or Yes or No.',
				},
				{
					displayName: 'Settings',
					name: 'settings',
					type: 'collection',
					placeholder: 'Add Setting',
					default: {},
					options: newFieldSettings,
				},
			],
		},
	],
};

export const description: INodeProperties[] = showFor(
	'table',
	['create'],
	[
		{
			displayName: 'Name',
			name: 'name',
			type: 'string',
			default: '',
			required: true,
			placeholder: 'e.g. Companies',
			description:
				'The name of the table, up to 100 characters. It needs at least one Latin letter or digit. The names new, edit and create are reserved.',
		},
		tableFields,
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
					description: 'What the table is for, up to 500 characters',
				},
				{ ...workbookLocator, description: 'The workbook to put the table into' },
			],
		},
	],
);

type FieldEntry = {
	name: string;
	type: WritableFieldType;
	isKey?: boolean;
	settings?: FieldSettings;
};

const KEY_TYPES: readonly WritableFieldType[] = ['boolean', 'select', 'text', 'url'];

const SETTING_LABELS: Record<string, string> = {
	allowNewChoices: 'Allow New Choices',
	choices: 'Choices',
	maximum: 'Maximum',
	minimum: 'Minimum',
	pattern: 'Pattern',
};

const TYPE_LABELS: Record<WritableFieldType, string> = {
	boolean: 'Yes or No',
	date: 'Date',
	datetime: 'Date and Time',
	multi_select: 'Multi-Select',
	number: 'Number',
	select: 'Select',
	text: 'Text',
	url: 'URL',
};

function checkFieldSettings({ name, type, isKey, settings }: FieldEntry, place: ErrorPlace): void {
	const fieldName = name.trim() || type;
	const typeLabel = TYPE_LABELS[type] ?? type;
	if (isKey && !KEY_TYPES.includes(type)) {
		throw new NodeOperationError(
			place.node,
			`Field "${fieldName}" cannot use Key Field with type ${typeLabel}`,
			{
				description: 'Key Field is only allowed for Select, Text, URL and Yes or No fields.',
				itemIndex: place.itemIndex,
			},
		);
	}
	for (const [key, value] of Object.entries(settings ?? {})) {
		if (value === undefined) continue;
		const allowed = FIELD_SETTING_TYPES[key];
		if (!allowed || allowed.includes(type)) continue;
		const settingLabel = SETTING_LABELS[key] ?? key;
		throw new NodeOperationError(
			place.node,
			`Field "${fieldName}" cannot use ${settingLabel} with type ${typeLabel}`,
			{
				description: `Remove ${settingLabel} from "${fieldName}", or choose a field type that supports it.`,
				itemIndex: place.itemIndex,
			},
		);
	}
}

const fieldBody = (entry: FieldEntry, place: ErrorPlace): FieldCreateWithKey => {
	checkFieldSettings(entry, place);
	const { name, type, isKey, settings } = entry;
	return {
		name,
		type,
		...(isKey && { is_key: true }),
		...newFieldBody(settings ?? {}, place),
	};
};

export const execute = forEachItem(async (ctx, itemIndex) => {
	const additional = ctx.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject;
	const text = ctx.getNodeParameter('additionalFields.description', itemIndex, '') as string;
	const workbookId = locatorId(ctx, 'workbook', itemIndex, 'additionalFields.workbookId');
	if ('workbookId' in additional && !workbookId) {
		throw new NodeOperationError(ctx.getNode(), 'Workbook is empty', {
			description:
				'Without it the table would be created outside any workbook. Choose a workbook, or remove it from Additional Fields.',
			itemIndex,
		});
	}
	const entries = ctx.getNodeParameter('tableFields.values', itemIndex, []) as FieldEntry[];
	const place: { node: INode; itemIndex: number } = { node: ctx.getNode(), itemIndex };
	const body: TableCreate = {
		name: ctx.getNodeParameter('name', itemIndex) as string,
		...(text && { description: text }),
		...(workbookId && { workbook_id: workbookId }),
		...(entries.length > 0 && { fields: entries.map((entry) => fieldBody(entry, place)) }),
	};
	const table = await apiRequest(ctx, {
		method: 'POST',
		path: '/tables',
		body,
		idempotencyKey: idempotencyKey(ctx, 'table.create', itemIndex, body),
		itemIndex,
	});
	return [table];
});
