import type { INodeProperties } from 'n8n-workflow';

/** Belongs into the collection `options`, where the pickers look for it. */
export const branch: INodeProperties = {
	displayName: 'Branch Name or ID',
	name: 'branchId',
	type: 'options',
	typeOptions: {
		loadOptionsMethod: 'getBranches',
		loadOptionsDependsOn: ['tableId.value'],
	},
	default: '',
	description:
		'Without it the default branch of the table is used. Add it first, because the lists of fields, views and enrichments show what is on this branch. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
};

export const TOOL_MAX_LIMIT = 100;

export const returnAll: INodeProperties = {
	displayName: 'Return All',
	name: 'returnAll',
	type: 'boolean',
	default: false,
	displayOptions: { hide: { '@tool': [true] } },
	description: 'Whether to return all results or only up to a given limit',
};

export const limit: INodeProperties = {
	displayName: 'Limit',
	name: 'limit',
	type: 'number',
	typeOptions: { minValue: 1 },
	default: 50,
	description: 'Max number of results to return',
	displayOptions: { show: { returnAll: [false] }, hide: { '@tool': [true] } },
};

export const toolLimit: INodeProperties = {
	displayName: 'Limit',
	name: 'limit',
	type: 'number',
	typeOptions: { minValue: 1, maxValue: TOOL_MAX_LIMIT },
	default: 50,
	description: 'Max number of results to return',
	hint: `At most ${TOOL_MAX_LIMIT} results when used as a tool.`,
	displayOptions: { show: { '@tool': [true] } },
};

export const pagination: INodeProperties[] = [returnAll, limit, toolLimit];

export const search: INodeProperties = {
	displayName: 'Search',
	name: 'search',
	type: 'string',
	default: '',
	placeholder: 'e.g. Companies',
	description: 'Return only items with this text in their name, up to 200 characters',
};

/** Sent as `field_key`. It changes only answers, the API takes names and IDs as input. */
export const fieldKeys: INodeProperties = {
	displayName: 'Field Keys',
	name: 'fieldKey',
	type: 'options',
	options: [
		{ name: 'ID', value: 'id' },
		{ name: 'Name', value: 'name' },
	],
	default: 'name',
	description:
		'How the fields (columns) of a row are named in the output. Renaming a field breaks expressions that use its name. Choose ID to avoid that.',
};

/** For the fields to return. Empty means all. */
export const fields: INodeProperties = {
	displayName: 'Field Names or IDs',
	name: 'fields',
	type: 'multiOptions',
	typeOptions: {
		loadOptionsMethod: 'getFields',
		loadOptionsDependsOn: ['tableId.value', 'options.branchId'],
	},
	default: [],
	description:
		'The fields (columns) to return, up to 50. Without any, all are returned. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
};

/** Shows properties for some operations of a resource, next to their own conditions. */
export const showFor = (
	resource: string,
	operations: string[],
	properties: INodeProperties[],
): INodeProperties[] =>
	properties.map((property) => ({
		...property,
		displayOptions: {
			...property.displayOptions,
			show: { ...property.displayOptions?.show, resource: [resource], operation: operations },
		},
	}));
