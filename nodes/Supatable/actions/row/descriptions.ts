import type { INodeProperties } from 'n8n-workflow';
import { search } from '../../descriptions/common';

type Operation = 'create' | 'update' | 'upsert';

const FLOWS =
	'Flows that watch the table start as after an edit in Supatable, and they can use credits. Automatic enrichment starts only when the API key has the scope runs:write, and runs:send if it sends to a connected app.';

const MAPPERS: Record<Operation, Pick<Mapper, 'method' | 'mode' | 'help'>> = {
	create: { method: 'getCreateColumns', mode: 'add', help: '' },
	update: {
		method: 'getUpdateColumns',
		mode: 'update',
		help: 'Match on the Row ID or on one or more fields. Fields are compared with rows of every status, text without regard to case. ',
	},
	upsert: {
		method: 'getUpsertColumns',
		mode: 'upsert',
		help: 'Match on a single key field, on up to 3 fields together, or on the Row ID. Matching on several fields or a field that is not a key field, for rows without a Row ID, also needs the scope rows:read. When several rows have the same values, it is an error and nothing changes. Only a key field also keeps two steps at the same moment from creating a row twice. An empty Row ID creates a row, an unknown one is an error. ',
	},
};

const MATCH_HINTS = {
	many: 'The fields that find the row. When you map by hand, they are marked "using to match" below.',
	one: 'The field that finds the row. When you map by hand, it is marked "using to match" below.',
};

type Mapper = {
	/** The function that gives the columns. */
	method: string;
	mode: 'add' | 'update' | 'upsert';
	help: string;
	/** Whether several columns can be matched together. */
	hasManyKeys?: boolean;
	/** Extra parameters whose change reloads the columns. */
	dependsOn?: string[];
	/** Shown when manual mapping is chosen and the table gives no columns. */
	noFieldsError?: string;
};

/** The mapper that `mapRow` reads. */
export const mapper = ({
	method,
	mode,
	help,
	hasManyKeys = false,
	dependsOn = [],
	noFieldsError = 'This table has no fields yet.',
}: Mapper): INodeProperties => ({
	displayName: 'Fields (Columns)',
	name: 'columns',
	type: 'resourceMapper',
	default: { mappingMode: 'defineBelow', value: null },
	noDataExpression: true,
	required: true,
	displayOptions: { hide: { tableId: [''] } },
	typeOptions: {
		loadOptionsDependsOn: ['tableId.value', 'options.branchId', ...dependsOn],
		resourceMapper: {
			resourceMapperMethod: method,
			mode,
			fieldWords: { singular: 'field', plural: 'fields' },
			addAllFields: true,
			multiKeyMatch: hasManyKeys,
			noFieldsError,
			...(mode !== 'add' && {
				matchingFieldsLabels: {
					hint: hasManyKeys ? MATCH_HINTS.many : MATCH_HINTS.one,
				},
			}),
		},
	},
	description: `${help}${FLOWS}`,
});

export const columns = (operation: Operation): INodeProperties =>
	mapper({ ...MAPPERS[operation], hasManyKeys: operation !== 'create' });

export const rowId: INodeProperties = {
	displayName: 'Row ID',
	name: 'rowId',
	type: 'string',
	default: '',
	required: true,
	placeholder: 'e.g. itm_m5x1p3a70011',
	description: 'The ID of the row, which the other operations of this node return',
};

/** Read it with `guardVersionOf`. */
export const ifVersion = (what: string, kept: string): INodeProperties => ({
	displayName: 'Only If Version',
	name: 'ifVersion',
	type: 'number',
	typeOptions: { minValue: 0 },
	default: 0,
	description: `${what} only when it still has this version, which every row of this node has as "version". Otherwise it is an error and ${kept}. A change of the status does not raise the version.`,
});

export const VERSION = {
	name: 'ifVersion',
	label: 'Only If Version',
	source: '"version" of the row you read before',
};

/** For the calls about the links of one row. */
export const linkField: INodeProperties = {
	displayName: 'Link Field Name or ID',
	name: 'fieldId',
	type: 'options',
	typeOptions: {
		loadOptionsMethod: 'getLinkFields',
		loadOptionsDependsOn: ['tableId.value', 'options.branchId'],
	},
	default: '',
	required: true,
	description:
		'The field (column) that links the row to rows of another table. Field names are not accepted; specify a field ID (use Table: Get to find IDs). Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
};

export const typecast: INodeProperties = {
	displayName: 'Typecast',
	name: 'typecast',
	type: 'boolean',
	default: false,
	description:
		'Whether to convert text to the type of its field, such as "120" to a number. It never guesses the order of a date and never creates a choice.',
};

export const ignoreFields: INodeProperties = {
	displayName: 'Ignore Input Fields',
	name: 'ignoreFields',
	type: 'string',
	default: '',
	displayOptions: { show: { '/columns.mappingMode': ['autoMapInputData'] } },
	placeholder: 'e.g. Score, Logo',
	description:
		'Fields of the input to leave out, with commas between them. A field that the table does not have or that is read-only is an error.',
};

/** For the options of a write. */
export const statusOption = (
	more: Pick<INodeProperties, 'displayName' | 'name' | 'description'>,
): INodeProperties => ({
	type: 'options',
	options: [
		{ name: 'Active', value: 'active' },
		{ name: 'Archived', value: 'archived' },
		{ name: 'Rejected', value: 'rejected' },
		{ name: 'To Review', value: 'staging' },
	],
	default: 'active',
	...more,
});

export const includeCellStates: INodeProperties = {
	displayName: 'Include Enrichment States',
	name: 'includeCellStates',
	type: 'boolean',
	default: false,
	description:
		'Whether to add "cell_states" to each row, which says for each enriched field how its last run ended',
};

export const includeLinks: INodeProperties = {
	displayName: 'Include Linked Row IDs',
	name: 'includeLinks',
	type: 'boolean',
	default: false,
	description:
		'Whether to add "links" to each row, with the first 100 linked row IDs and the total for each link field',
};

/** `RowQuery.search` of the contract. The API counts the characters. */
export const rowSearch: INodeProperties = {
	...search,
	placeholder: 'e.g. Northwind',
	description:
		'Only rows with this text in one of their fields. 3 to 200 characters, without the spaces around them, and at most 198 when the text has a colon or starts with a quote or [. It replaces the search of a view.',
};

export const runOptions: INodeProperties[] = [
	{
		displayName: 'Run ID',
		name: 'runId',
		type: 'string',
		default: '',
		placeholder: 'e.g. run_m5x20b9c0031',
		description:
			'Only rows in which this run filled a cell, found the same value, failed or lacked a needed input, of the same table and branch. A row for which no source had a value, or that had values already, can be missing. The API key also needs the scope runs:read.',
	},
	{
		displayName: 'Run Rows',
		name: 'runRows',
		type: 'options',
		options: [
			{
				name: 'All Rows',
				value: 'all',
				description: 'Rows that the run filled, found unchanged or failed on',
			},
			{
				name: 'Failed Rows',
				value: 'failed',
				description: 'Rows with a cell that failed in the run and was not filled since',
			},
		],
		default: 'all',
		description: 'Which rows of the run to return, together with Run ID',
	},
];

export const optionsWith = (options: INodeProperties[]): INodeProperties => ({
	displayName: 'Options',
	name: 'options',
	type: 'collection',
	placeholder: 'Add option',
	default: {},
	options,
});
