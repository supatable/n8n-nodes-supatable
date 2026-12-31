import type { INodeProperties } from 'n8n-workflow';
import { branch, fields } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { filterProperties, statusesProperty } from '../../helpers/filter';
import { rowSearch, runOptions } from '../row/descriptions';

export const runId: INodeProperties = {
	displayName: 'Run ID',
	name: 'runId',
	type: 'string',
	default: '',
	required: true,
	placeholder: 'e.g. run_m5x20b9c0031',
	description:
		'The ID that Run: Start gives. Items with the same run are handled together, with one request.',
};

/** Leaves out "All Rows", so that a run never works on a whole table by mistake. */
const selectionProperties: INodeProperties[] = filterProperties.map((property) => ({
	...property,
	...(property.name === 'filterBy' && {
		options: property.options?.filter((option) => !('value' in option && option.value === 'none')),
		default: 'view',
	}),
	displayOptions: { show: { ...property.displayOptions?.show, rowsBy: ['selection'] } },
}));

const rowSources = [
	{ name: 'Row IDs', value: 'ids', description: 'Rows by their IDs, for example from the input' },
	{
		name: 'View or Filter',
		value: 'selection',
		description: 'Rows that Supatable finds when the step runs, up to 1,000',
	},
];

const rowCount = {
	name: 'Number of Rows',
	value: 'count',
	description: 'Only a number, when the rows are not known yet',
};

const noRows = {
	name: 'No Rows',
	value: 'none',
	description:
		'For an enrichment that the list marks with "adds new rows". It finds its rows itself, so it takes no rows, fields or write mode.',
};

const rowsBy = (hasCount: boolean): INodeProperties => ({
	displayName: 'Rows By',
	name: 'rowsBy',
	type: 'options',
	options: [...(hasCount ? [rowCount] : []), ...rowSources, noRows],
	default: 'ids',
	description:
		'How to choose the rows to run on, up to 1,000 for each run. An enrichment that adds new rows needs No Rows.',
});

/** Settings of a run on rows. An enrichment that adds new rows has no use for them. */
const onRows = { hide: { rowsBy: ['none'] } };

const countProperty: INodeProperties = {
	displayName: 'Number of Rows',
	name: 'rowCount',
	type: 'number',
	typeOptions: { minValue: 1, maxValue: 1000 },
	displayOptions: { show: { rowsBy: ['count'] } },
	default: 1,
	description: 'How many rows the run would have. Rows that need no work cannot be left out.',
};

const writeMode: INodeProperties = {
	displayName: 'Write Mode',
	name: 'writeMode',
	type: 'options',
	displayOptions: onRows,
	options: [
		{ name: 'As Set in the Enrichment', value: 'saved' },
		{ name: 'Fill Empty Only', value: 'fill_empty', description: 'Keep every value that is there' },
		{ name: 'Overwrite', value: 'overwrite', description: 'Replace values that are there' },
		{
			name: 'Review First',
			value: 'review_first',
			description:
				'Hold new values until a person accepts them in Supatable. Works only in a table that reviews all changes, and not for an enrichment that sends to a connected app.',
		},
	],
	default: 'saved',
	description: 'What happens to values that are already in the fields',
};

/** The table, what to run and on which rows. Run: Start and Run: Estimate ask for the same. */
export const targetProperties = (hasCount: boolean): INodeProperties[] => [
	tableLocator,
	{
		displayName: 'Enrichment Name or ID',
		name: 'enrichmentId',
		type: 'options',
		typeOptions: {
			loadOptionsMethod: 'getRunnableEnrichments',
			loadOptionsDependsOn: ['tableId.value', 'options.branchId'],
		},
		default: '',
		description:
			'What to run. Choose an enrichment, fields or both. One marked with "adds new rows" also needs No Rows in Rows By, and one marked with "sends to" needs the scope runs:send. The list has only enrichments that can run now; use Enrichment: Get Many to list IDs. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	},
	{
		...fields,
		name: 'fieldIds',
		displayOptions: onRows,
		description:
			'The fields (columns) to fill, up to 50. Without any, all of the enrichment are filled. Without an enrichment it is found from them, so they must belong to the same one. If that enrichment sends to a connected app, this run sends there too; Run: Estimate shows it as sends_to. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	},
	rowsBy(hasCount),
	{
		displayName: 'Row IDs',
		name: 'rowIds',
		type: 'string',
		displayOptions: { show: { rowsBy: ['ids'] } },
		default: '',
		required: true,
		placeholder: 'e.g. itm_m5x1p3a70011',
		description:
			'The row of this item, usually its ID from the input, or several with commas between them. The rows of all items with the same settings go into one run, or into several when there are more than 1,000.',
	},
	...(hasCount ? [countProperty] : []),
	...selectionProperties,
	writeMode,
];

const forSelection = { show: { '/rowsBy': ['selection'] } };

/** An enrichment belongs to one branch, so another one gives 404. */
const enrichmentBranch: INodeProperties = {
	...branch,
	description: `The enrichment must belong to this branch, otherwise the step fails and says that it was not found. ${branch.description}`,
};

/** Runs work only on active rows, so other statuses are not offered here. */
const runStatuses: INodeProperties = {
	...statusesProperty,
	options: [{ name: 'Active', value: 'active' }],
	description:
		'Only active rows can run. Choose Active when the view shows other rows too, otherwise the step fails.',
	displayOptions: forSelection,
};

/** For the collection `options` of Run: Start and Run: Estimate. */
export const targetOptions: INodeProperties[] = [
	enrichmentBranch,
	...runOptions.map((option) => ({ ...option, displayOptions: forSelection })),
	{ ...rowSearch, displayOptions: forSelection },
	runStatuses,
];

const highest = (displayName: string, name: string): INodeProperties => ({
	displayName,
	name,
	type: 'number',
	typeOptions: { minValue: 0 },
	default: 0,
	description: 'Do not start when the estimate for this balance is higher or not known',
});

export const maxEstimate: INodeProperties = {
	displayName: 'Highest Cost',
	name: 'maxEstimate',
	type: 'collection',
	placeholder: 'Add Balance',
	default: {},
	description:
		'Checked for each run before it starts. It does not stop a run that is under way, so it is not a spending limit. With No Rows nothing can be checked, because the cost is not known before the run: leave it empty there, otherwise nothing starts.',
	options: [
		highest('AI Credits', 'aiCredits'),
		highest('Data Credits', 'dataCredits'),
		highest('Operations', 'operations'),
	],
};

export const requestKey: INodeProperties = {
	displayName: 'Request Key',
	name: 'requestKey',
	type: 'string',
	default: '',
	placeholder: 'e.g. order-1001',
	description:
		'A value that is unique for this run, such as the ID of an order. The same key gives the same run and never starts a second one, also in another execution. Without it only Retry On Fail is protected. Up to 255 characters.',
};
