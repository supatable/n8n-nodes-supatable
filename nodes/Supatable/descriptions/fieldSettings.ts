import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { ColorValues, WritableFieldTypeValues } from '../generated/contract';

/** `FieldName` of the contract. */
export const FIELD_NAME_HELP =
	'Must be different from the other fields of the table. The names ID, constructor, prototype and __proto__ are taken';

export const fieldType: INodeProperties = {
	displayName: 'Type',
	name: 'type',
	type: 'options',
	options: [
		{ name: 'Date', value: 'date' },
		{ name: 'Date and Time', value: 'datetime' },
		{ name: 'Multi-Select', value: 'multi_select' },
		{ name: 'Number', value: 'number' },
		{ name: 'Select', value: 'select' },
		{ name: 'Text', value: 'text' },
		{ name: 'URL', value: 'url' },
		{ name: 'Yes or No', value: 'boolean' },
	],
	default: 'text',
	required: true,
	description: 'What the field (column) holds. It cannot be changed later here.',
};

/** Field: Create also links tables. In Table: Create the fields can only hold values. */
export const fieldTypeOrLink: INodeProperties = {
	...fieldType,
	options: [
		...(fieldType.options ?? []),
		{ name: 'Link to Rows', value: 'relation', description: 'Rows of a table, also of this one' },
	].sort((one, two) => one.name.localeCompare(two.name)),
};

const colors: INodePropertyOptions[] = [...ColorValues]
	.sort()
	.map((color) => ({ name: `${color[0].toUpperCase()}${color.slice(1)}`, value: color }));

const choiceLabel: INodeProperties = {
	displayName: 'Label',
	name: 'label',
	type: 'string',
	default: '',
	placeholder: 'e.g. Lead',
	description: 'The text people see, up to 200 characters',
};

const newChoices: INodeProperties = {
	displayName: 'Choices',
	name: 'choices',
	type: 'fixedCollection',
	typeOptions: { multipleValues: true, sortable: true },
	placeholder: 'Add Choice',
	default: {},
	description: 'The values people can choose from, up to 200. Only for Select and Multi-Select.',
	options: [
		{
			displayName: 'Choice',
			name: 'values',
			values: [
				{ ...choiceLabel, required: true },
				{
					displayName: 'Color',
					name: 'color',
					type: 'options',
					options: [{ name: 'No Color', value: '' }, ...colors],
					default: '',
				},
			],
		},
	],
};

const changedChoices: INodeProperties = {
	...newChoices,
	description:
		'Choices to change or to add, up to 200. Choices you leave out stay as they are. To remove one, open Supatable. Only for Select and Multi-Select.',
	options: [
		{
			displayName: 'Choice',
			name: 'values',
			values: [
				{
					displayName: 'Choice ID',
					name: 'id',
					type: 'string',
					default: '',
					placeholder: 'e.g. opt_lead',
					description:
						'The choice to change. Leave it empty to add a new one. Table: Get shows the IDs.',
				},
				choiceLabel,
				{
					displayName: 'Color',
					name: 'color',
					type: 'options',
					options: [
						{ name: 'Keep Color', value: '' },
						{ name: 'No Color', value: 'none' },
						...colors,
					],
					default: '',
				},
			],
		},
	],
};

const allowNewChoices: INodeProperties = {
	displayName: 'Allow New Choices',
	name: 'allowNewChoices',
	type: 'boolean',
	default: false,
	description: 'Whether a new value adds a choice by itself. Only for Select.',
};

const description: INodeProperties = {
	displayName: 'Description',
	name: 'description',
	type: 'string',
	default: '',
	description: 'What the field (column) is for, up to 4,000 characters',
};

const maximum: INodeProperties = {
	displayName: 'Maximum',
	name: 'maximum',
	type: 'number',
	default: 0,
	description: 'The largest number, or the longest text. Only for Number and Text.',
};

const minimum: INodeProperties = {
	displayName: 'Minimum',
	name: 'minimum',
	type: 'number',
	default: 0,
	description: 'The smallest number, or the shortest text. Only for Number and Text.',
};

const pattern: INodeProperties = {
	displayName: 'Pattern',
	name: 'pattern',
	type: 'string',
	default: '',
	placeholder: 'e.g. ^[A-Z]{2}[0-9]+$',
	description:
		'A regular expression that the text has to match, up to 200 characters. Must start with ^ and end with $, with at most one quantifier (*, +, ?, or {); groups, alternation and backreferences are not allowed. Only for Text.',
};

const required: INodeProperties = {
	displayName: 'Required',
	name: 'required',
	type: 'boolean',
	default: false,
	description: 'Whether every row needs a value',
};

/** Settings of a field in a new table. */
export const newFieldSettings: INodeProperties[] = [
	allowNewChoices,
	newChoices,
	description,
	maximum,
	minimum,
	pattern,
	required,
];

const VALUE_TYPES: string[] = [...WritableFieldTypeValues];

export const FIELD_SETTING_TYPES: Record<string, string[]> = {
	allowNewChoices: ['select'],
	choices: ['multi_select', 'select'],
	maximum: ['number', 'text'],
	minimum: ['number', 'text'],
	pattern: ['text'],
	required: VALUE_TYPES,
};

const forLinks = { show: { '/type': ['relation'] } };

const linkSettings: INodeProperties[] = [
	{
		displayName: 'Several Rows in This Field',
		name: 'multiple',
		type: 'boolean',
		displayOptions: forLinks,
		default: false,
		description:
			'Whether a row of this table can link more than one row. Without this setting it can.',
	},
	{
		displayName: 'Linked Table Branch Name or ID',
		name: 'linkBranchId',
		type: 'options',
		typeOptions: {
			loadOptionsMethod: 'getLinkBranches',
			loadOptionsDependsOn: ['linkTableId.value'],
		},
		displayOptions: forLinks,
		default: '',
		description:
			'The branch of the linked table. Without it the default branch is used. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	},
	{
		displayName: 'Name of the Field in the Linked Table',
		name: 'inverseName',
		type: 'string',
		displayOptions: forLinks,
		default: '',
		description:
			'The name of the field (column) that the linked table gets, up to 200 characters. Without it the field is named after this table.',
	},
	{
		displayName: "Several Rows in the Linked Table's Field",
		name: 'inverseMultiple',
		type: 'boolean',
		displayOptions: forLinks,
		default: false,
		description:
			'Whether a row of the linked table can be linked from more than one row. Without this setting it can.',
	},
];

/** The same settings, each shown only for the types that have it. Needs `type` at the top level. */
const valueSettings: INodeProperties[] = newFieldSettings.map((property) => {
	const types = FIELD_SETTING_TYPES[property.name];
	const isRequired = property.name === 'required';
	return {
		...property,
		...(isRequired && {
			description: 'Whether every row needs a value. Only possible while the table has no rows.',
		}),
		...(types && { displayOptions: { show: { '/type': types } } }),
	};
});

export const newFieldSettingsByType: INodeProperties[] = [...valueSettings, ...linkSettings].sort(
	(one, two) => one.displayName.localeCompare(two.displayName),
);

const RULES_REPLACED = 'Minimum, Maximum and Pattern replace the old rules together.';

export const changedFieldSettings: INodeProperties[] = [
	allowNewChoices,
	changedChoices,
	{
		...description,
		description:
			'What the field (column) is for, up to 4,000 characters. Empty removes the old text.',
	},
	{ ...maximum, description: `${maximum.description} ${RULES_REPLACED}` },
	{ ...minimum, description: `${minimum.description} ${RULES_REPLACED}` },
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		default: '',
		description: `The new name, up to 200 characters. ${FIELD_NAME_HELP}.`,
	},
	{ ...pattern, description: `${pattern.description} ${RULES_REPLACED}` },
	{
		displayName: 'Remove Rules',
		name: 'removeRules',
		type: 'boolean',
		default: false,
		description: 'Whether to remove minimum, maximum and pattern',
	},
	{
		...required,
		description: 'Whether every row needs a value. Refused while a row has none.',
	},
];
