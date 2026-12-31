import type { INodeProperties } from 'n8n-workflow';
import type { FilterOp } from '../generated/contract';

export const NO_VALUE_OPS: FilterOp[] = ['empty', 'not_empty', 'true', 'false'];

type FieldList = 'getFilterableFields' | 'getViewFilterFields';

const rulePropertiesOf = (fieldList: FieldList): INodeProperties[] => [
	{
		displayName: 'Field Name or ID',
		name: 'field',
		type: 'options',
		typeOptions: {
			loadOptionsMethod: fieldList,
			loadOptionsDependsOn: ['tableId.value', 'options.branchId'],
		},
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Operator Name or ID',
		name: 'op',
		type: 'options',
		typeOptions: {
			loadOptionsMethod: 'getFilterOperators',
			loadOptionsDependsOn: ['&field', 'tableId.value', 'options.branchId'],
		},
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Value',
		name: 'value',
		type: 'string',
		displayOptions: { hide: { op: [...NO_VALUE_OPS] } },
		default: '',
		placeholder: 'e.g. 50',
		description:
			'Up to 500 characters. Choices by ID or exact label. Put commas between several values, up to 100, or use an expression that gives a list. A rule on a date takes YYYY-MM-DD, for example {{ $today.toISODate() }}.',
	},
	{
		displayName: 'Upper Value',
		name: 'value2',
		type: 'string',
		displayOptions: { show: { op: ['between'] } },
		default: '',
		placeholder: 'e.g. 500',
		description: 'The upper end, up to 64 characters. Both ends are included.',
	},
];

/** Shown for a filter alone, and again for a filter that narrows a view. */
const formPropertiesOf = (fieldList: FieldList): INodeProperties[] => [
	{
		displayName: 'Must Match',
		name: 'filterMode',
		type: 'options',
		options: [
			{ name: 'All Rules', value: 'all' },
			{ name: 'Any Rule', value: 'any' },
		],
		default: 'all',
		description: 'Whether a row has to match every rule or at least one',
	},
	{
		displayName: 'Rules',
		name: 'filterRules',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Rule',
		default: {},
		description: 'Up to 50 rules',
		options: [{ displayName: 'Rule', name: 'rule', values: rulePropertiesOf(fieldList) }],
	},
	{
		displayName: 'Filter (JSON)',
		name: 'filterJson',
		type: 'json',
		required: true,
		default: '{ "mode": "all", "rules": [] }',
		description:
			'Up to 50 rules and groups one level deep. Object with mode ("all" or "any") and rules (field, op, value, and value2 for "between"), for example {"mode":"all","rules":[{"field":"Employees","op":"gte","value":50}]}. Operators: contains, not_contains, eq, neq, starts, not_starts, ends, gt, gte, lt, lte, between, before, after, on_or_before, on_or_after, true, false, any, none, has_any, has_all, has_none, empty, not_empty.',
	},
];

export const formsFor = (
	show: (form: string) => Record<string, string[]>,
	fieldList: FieldList = 'getFilterableFields',
): INodeProperties[] =>
	formPropertiesOf(fieldList).map((property) => ({
		...property,
		displayOptions: { show: show(property.name === 'filterJson' ? 'json' : 'rules') },
	}));
