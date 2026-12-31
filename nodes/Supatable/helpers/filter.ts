import type { IDataObject, INode, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { idFrom } from '../descriptions/address';
import { choiceOf } from '../descriptions/choice';
import { formsFor, NO_VALUE_OPS } from '../descriptions/filterForms';
import { viewLocator } from '../descriptions/locators';
import type {
	Filter,
	FilterOp,
	FilterRule,
	RowSelection,
	RowStatus,
	Sort,
} from '../generated/contract';

/** Reads a parameter of the node: `(name, fallback) => ctx.getNodeParameter(name, i, fallback)`. */
export type ReadParameter = (name: string, fallback: unknown) => unknown;

/** Both come from the options of an operation. An empty list means the default of the API. */
export type SelectionOptions = { search?: string; statuses?: RowStatus[] };

type RuleInput = { field?: string; op?: string; value?: unknown; value2?: unknown };

const LIST_OPS: FilterOp[] = ['any', 'none', 'has_any', 'has_all', 'has_none'];
const SYSTEM_SORTS = new Set(['id', 'created_at', 'updated_at']);
const MAX_SORTS = 3;

function refuse(node: INode, message: string, description: string, itemIndex?: number): never {
	throw new NodeOperationError(node, message, { description, itemIndex });
}

function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/** A list from an expression, a list written as JSON, or values with commas between them. */
function listOf(value: unknown): string[] {
	if (Array.isArray(value)) return value.map(String);
	if (value === undefined || value === null) return [];
	const text = String(value).trim();
	const list = text.startsWith('[') ? parsed(text) : undefined;
	if (Array.isArray(list)) return list.map(String);
	return text
		.split(',')
		.map((entry) => entry.trim())
		.filter((entry) => entry !== '');
}

function invalidDate(node?: INode, itemIndex?: number): never {
	if (node) {
		refuse(node, 'The date in the filter is not valid', 'Check the expression that gives this date.', itemIndex);
	}
	throw new Error('The date in the filter is not valid');
}

/** An empty value stays in the rule, so that the API refuses it. Without it more rows would match. */
function singleOf(value: unknown, node?: INode, itemIndex?: number): string | number | null {
	if (value === undefined || value === null) return null;
	if (value instanceof Date) {
		if (Number.isNaN(value.getTime())) invalidDate(node, itemIndex);
		return value.toISOString();
	}
	if (typeof value === 'object' && !Array.isArray(value) && typeof (value as IDataObject).toISO === 'function') {
		const iso = (value as { toISO(): string | null }).toISO();
		if (!iso) invalidDate(node, itemIndex);
		return iso;
	}
	return typeof value === 'number' ? value : String(value);
}

function ruleOf(
	{ field = '', op: name = '', value, value2 }: RuleInput,
	node: INode,
	itemIndex?: number,
): FilterRule {
	const op = name as FilterOp;
	if (NO_VALUE_OPS.includes(op)) return { field, op };
	if (LIST_OPS.includes(op)) return { field, op, value: listOf(value) };
	const rule = { field, op, value: singleOf(value, node, itemIndex) };
	return op === 'between' ? { ...rule, value2: singleOf(value2, node, itemIndex) } : rule;
}

function rulesFilter(node: INode, read: ReadParameter, itemIndex?: number): Filter {
	const { rule: rules = [] } = read('filterRules', {}) as { rule?: RuleInput[] };
	const hint = 'Add a rule, or change what the rows are filtered by.';
	if (rules.length === 0) refuse(node, 'The filter has no rules', hint, itemIndex);
	const open = rules.findIndex(({ field, op }) => !field || !op);
	if (open !== -1) {
		const message = `Rule ${open + 1} of the filter is not complete`;
		refuse(node, message, 'Choose a field and an operator, or remove the rule.', itemIndex);
	}
	return {
		mode: choiceOf(node, 'Must Match', read('filterMode', 'all'), ['all', 'any'] as const, {
			itemIndex,
		}),
		rules: rules.map((entry) => ruleOf(entry, node, itemIndex)),
	};
}

/** The API checks the rules. Here only what could turn a broken filter into all rows. */
function jsonFilter(node: INode, read: ReadParameter, itemIndex?: number): Filter {
	const given = read('filterJson', '');
	const filter = (typeof given === 'string' ? parsed(given) : given) as Partial<Filter> | null;
	if (Array.isArray(filter?.rules) && filter.rules.length > 0) return filter as Filter;
	const form = '{ "mode": "all", "rules": [{ "field": "Email", "op": "not_empty" }] }';
	return refuse(node, 'The filter is not valid', `Send an object like ${form}.`, itemIndex);
}

function viewOf(node: INode, read: ReadParameter, itemIndex?: number): string {
	const id = idFrom(node, 'view', read('viewId', ''), itemIndex);
	if (id) return id;
	const hint = 'Choose a view, or choose "All Rows" in Filter By.';
	return refuse(node, 'No view is chosen', hint, itemIndex);
}

const FILTER_BY = ['none', 'view', 'rules', 'json'] as const;
const NARROW_BY = ['none', 'rules', 'json'] as const;

/** Reads Filter By and its parameters. A filter that is chosen and empty is an error, never all rows. */
export function readSelection(
	node: INode,
	read: ReadParameter,
	{ search, statuses }: SelectionOptions = {},
	itemIndex?: number,
): RowSelection {
	const by = choiceOf(node, 'Filter By', read('filterBy', 'none'), FILTER_BY, { itemIndex });
	const narrow =
		by === 'view'
			? choiceOf(node, 'Narrow the View By', read('narrowBy', 'none'), NARROW_BY, { itemIndex })
			: by;
	return {
		...(by === 'view' && { view_id: viewOf(node, read, itemIndex) }),
		...(narrow === 'rules' && { filter: rulesFilter(node, read, itemIndex) }),
		...(narrow === 'json' && { filter: jsonFilter(node, read, itemIndex) }),
		...(search && { search }),
		...(statuses && { statuses }),
	};
}

/** The value of `sortProperty`. Undefined when it was never set. */
export function readSort(
	node: INode,
	value: { rule?: Partial<Sort>[] } | undefined,
	itemIndex?: number,
): Sort[] | undefined {
	const rules = value?.rule;
	if (rules && rules.length > MAX_SORTS) {
		const hint = `Remove ${rules.length - MAX_SORTS} of the ${rules.length} sort fields.`;
		refuse(node, `Rows can be sorted by up to ${MAX_SORTS} fields`, hint, itemIndex);
	}
	const sort = rules?.map(({ field = '', direction = 'asc' }, index) => {
		if (field === '') {
			refuse(node, `Sort field ${index + 1} is empty`, 'Choose a field.', itemIndex);
		}
		const dir = choiceOf(node, 'Direction', direction, ['asc', 'desc'] as const, { itemIndex });
		if (field === 'updated_at' && dir !== 'desc') {
			refuse(
				node,
				'Updated At can only be sorted descending',
				'Set Direction to Descending for Updated At.',
				itemIndex,
			);
		}
		return { field, direction: dir };
	});
	if (sort && sort.length > 1) {
		const system = sort.find(({ field }) => SYSTEM_SORTS.has(field));
		if (system) {
			refuse(
				node,
				`System sort field "${system.field}" cannot be combined with other sort fields`,
				'Sort by this system field alone, or remove it to sort by table fields.',
				itemIndex,
			);
		}
	}
	return sort;
}

/** A filter for rows that have exactly these values, for an update by columns. */
export function matchFilter(values: IDataObject, node?: INode, itemIndex?: number): Filter {
	const rules = Object.entries(values).map(([field, value]): FilterRule => {
		if (typeof value === 'boolean') return { field, op: value ? 'true' : 'false' };
		return { field, op: 'eq', value: singleOf(value, node, itemIndex) };
	});
	return { mode: 'all', rules };
}

/** Filter By with its parameters. Give them to `showFor` for the operations that filter. */
export const filterProperties: INodeProperties[] = [
	{
		displayName: 'Filter By',
		name: 'filterBy',
		type: 'options',
		options: [
			{ name: 'All Rows', value: 'none', description: 'Do not filter' },
			{ name: 'JSON', value: 'json', description: 'A filter as the API takes it' },
			{ name: 'Rules', value: 'rules', description: 'Compare fields with values' },
			{ name: 'View', value: 'view', description: 'Use the filter and the sort of a saved view' },
		],
		default: 'none',
		description: 'Which rows to use',
	},
	{ ...viewLocator, required: true, displayOptions: { show: { filterBy: ['view'] } } },
	{
		displayName: 'Narrow the View By',
		name: 'narrowBy',
		type: 'options',
		displayOptions: { show: { filterBy: ['view'] } },
		options: [
			{ name: 'JSON', value: 'json', description: 'A filter as the API takes it' },
			{ name: 'Nothing', value: 'none', description: 'Every row of the view' },
			{ name: 'Rules', value: 'rules', description: 'Compare fields with values' },
		],
		default: 'none',
		description: 'With a filter of your own, a row must match both the view and the filter',
	},
	...formsFor((form) => ({ filterBy: [form] })),
	...formsFor((form) => ({ filterBy: ['view'], narrowBy: [form] })),
];

/** For the options of an operation, or as a parameter with its own `displayOptions`. */
export const sortBy = (
	loadOptionsMethod: 'getSortableFields' | 'getViewSortFields',
	description: string,
): INodeProperties => ({
	displayName: 'Sort',
	name: 'sort',
	type: 'fixedCollection',
	typeOptions: { multipleValues: true, sortable: true },
	placeholder: 'Add Sort Field',
	default: {},
	description,
	options: [
		{
			displayName: 'Sort Field',
			name: 'rule',
			values: [
				{
					displayName: 'Field Name or ID',
					name: 'field',
					type: 'options',
					typeOptions: {
						loadOptionsMethod,
						loadOptionsDependsOn: ['tableId.value', 'options.branchId'],
					},
					default: '',
					description:
						'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				},
				{
					displayName: 'Direction',
					name: 'direction',
					type: 'options',
					options: [
						{ name: 'Ascending', value: 'asc' },
						{ name: 'Descending', value: 'desc' },
					],
					default: 'asc',
				},
			],
		},
	],
});

export const sortProperty = sortBy(
	'getSortableFields',
	'Up to 3 fields. It replaces the sort of a view. Text and URL fields are compared by their first 128 characters, then by Row ID.',
);

export const statusesProperty: INodeProperties = {
	displayName: 'Statuses',
	name: 'statuses',
	type: 'multiOptions',
	options: [
		{ name: 'Active', value: 'active' },
		{ name: 'Archived', value: 'archived' },
		{ name: 'Rejected', value: 'rejected' },
		{ name: 'To Review', value: 'staging' },
	],
	default: [],
	description:
		'Only rows with these statuses. Without any, active rows or the statuses of the view.',
};
