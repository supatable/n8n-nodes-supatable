import type { INodeProperties } from 'n8n-workflow';
import { branch, fieldKeys } from '../Supatable/descriptions/common';
import { tableLocator } from '../Supatable/descriptions/locators';

const forRows = { show: { triggerOn: ['rowEvents'] } };
const forRuns = { show: { triggerOn: ['runEvents'] } };

const triggerOn: INodeProperties = {
	displayName: 'Trigger On',
	name: 'triggerOn',
	type: 'options',
	noDataExpression: true,
	options: [
		{
			name: 'Row Events',
			value: 'rowEvents',
			description: 'Rows of a table are created, changed or deleted',
		},
		{
			name: 'Run Events',
			value: 'runEvents',
			description: 'An enrichment run starts or ends',
		},
	],
	default: 'rowEvents',
};

const rowEvents: INodeProperties = {
	displayName: 'Events',
	name: 'rowEvents',
	type: 'multiOptions',
	required: true,
	options: [
		{ name: 'Row Created', value: 'row.created' },
		{ name: 'Row Deleted', value: 'row.deleted' },
		{
			name: 'Row Updated',
			value: 'row.updated',
			description: 'Values of the row changed',
		},
		{
			name: 'Status Changed',
			value: 'row.status_changed',
			description: 'The row moved between Active, To Review, Rejected and Archived',
		},
	],
	default: [],
	description: 'What starts the workflow',
	displayOptions: forRows,
};

const runEvents: INodeProperties = {
	displayName: 'Events',
	name: 'runEvents',
	type: 'multiOptions',
	required: true,
	options: [
		{ name: 'Run Cancelled', value: 'run.cancelled' },
		{ name: 'Run Completed', value: 'run.completed' },
		{ name: 'Run Completed With Errors', value: 'run.completed_with_errors' },
		{ name: 'Run Expired', value: 'run.expired' },
		{ name: 'Run Failed', value: 'run.failed' },
		{ name: 'Run Started', value: 'run.started' },
	],
	default: [],
	description:
		'What starts the workflow. To react to the end of every run, choose all except Run Started. A pause sends no event.',
	displayOptions: forRuns,
};

const enrichments: INodeProperties = {
	displayName: 'Enrichment Names or IDs',
	name: 'enrichmentIds',
	type: 'multiOptions',
	typeOptions: {
		loadOptionsMethod: 'getEnrichments',
		loadOptionsDependsOn: ['tableId.value', 'options.branchId'],
	},
	default: [],
	description:
		'Only runs of these enrichments, up to 50. Without any, runs of every enrichment count. The list needs a table. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	displayOptions: forRuns,
};

const includeRowValues: INodeProperties = {
	displayName: 'Include Row Values',
	name: 'includeRowValues',
	type: 'boolean',
	default: false,
	description:
		'Whether to read the values of the rows when the event arrives. They are the values at that moment, which can be newer than the event. A deleted row has IDs and no values. If the read fails or takes longer than 8 seconds, n8n answers 500 and Supatable sends the event again for about 65 hours.',
	displayOptions: forRows,
};

const onlyFields: INodeProperties = {
	displayName: 'Only These Field Names or IDs',
	name: 'fieldIds',
	type: 'multiOptions',
	typeOptions: {
		loadOptionsMethod: 'getFields',
		loadOptionsDependsOn: ['tableId.value', 'options.branchId'],
	},
	displayOptions: { show: { '/rowEvents': ['row.updated'] } },
	default: [],
	description:
		'Fields (columns) that count for Row Updated, up to 50. Without any, every change counts. A change that is too large to list its fields is sent anyway. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
};

const ignoreRuns: INodeProperties = {
	displayName: 'Ignore Changes Made by Runs',
	name: 'ignoreRuns',
	type: 'boolean',
	default: false,
	description:
		'Whether to leave out values that an enrichment run wrote. Changes this workflow makes itself are not left out, use Only These Field Names or IDs for those.',
};

const onlyStatuses: INodeProperties = {
	displayName: 'Only These Statuses',
	name: 'statuses',
	type: 'multiOptions',
	displayOptions: { show: { '/rowEvents': ['row.status_changed'] } },
	options: [
		{ name: 'Active', value: 'active' },
		{ name: 'Archived', value: 'archived' },
		{ name: 'Rejected', value: 'rejected' },
		{ name: 'To Review', value: 'staging' },
	],
	default: [],
	description: 'New statuses that count for Status Changed. Without any, every new status counts.',
};

const optionsWith = (
	displayOptions: INodeProperties['displayOptions'],
	options: INodeProperties[],
): INodeProperties => ({
	displayName: 'Options',
	name: 'options',
	type: 'collection',
	placeholder: 'Add option',
	default: {},
	displayOptions,
	options,
});

const notice = (
	name: string,
	displayName: string,
	displayOptions?: INodeProperties['displayOptions'],
): INodeProperties => ({ displayName, name, type: 'notice', default: '', displayOptions });

/** Row and run events have names of their own, so a choice of one kind never stays for the other. */
export const properties: INodeProperties[] = [
	triggerOn,
	{ ...tableLocator, description: 'The table to watch', displayOptions: forRows },
	{
		...tableLocator,
		required: false,
		description: 'Only runs of this table. Without it, runs of the whole team count.',
		displayOptions: forRuns,
	},
	rowEvents,
	runEvents,
	enrichments,
	includeRowValues,
	notice(
		'rowNotice',
		'An event can arrive twice. To skip repeats, compare event_id and row_id together. If this workflow writes to the same table, choose Only These Field Names or IDs and leave out the ones it writes, or it starts itself again without end.',
		forRows,
	),
	notice(
		'runNotice',
		'An event can arrive twice. To skip repeats, compare event_id. The run is read when the event arrives: if the read fails or takes longer than 8 seconds, n8n answers 500 and Supatable sends the event again for about 65 hours. If this workflow starts runs itself, choose enrichments that it does not start, or it starts itself again without end and uses up your credits.',
		forRuns,
	),
	optionsWith(forRows, [
		branch,
		{ ...fieldKeys, displayOptions: { show: { '/includeRowValues': [true] } } },
		ignoreRuns,
		onlyFields,
		onlyStatuses,
	]),
	optionsWith(forRuns, [
		{ ...branch, description: `Only used when a table is chosen. ${branch.description}` },
	]),
];
