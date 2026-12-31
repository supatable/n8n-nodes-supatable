import type { INodeProperties } from 'n8n-workflow';
import { pagination, showFor } from '../../descriptions/common';
import { listItems } from '../../descriptions/list';
import { tableLocator } from '../../descriptions/locators';
import { locatorId, optionTextOf, textListOf } from '../../descriptions/read';
import { forEachItem } from '../types';
import { outputProperties, readOutput, shownRun } from './output';

const filters: INodeProperties[] = [
	{
		displayName: 'Enrichment Name or ID',
		name: 'enrichmentId',
		type: 'options',
		typeOptions: {
			loadOptionsMethod: 'getEnrichments',
			loadOptionsDependsOn: ['tableId.value'],
		},
		default: '',
		description:
			'Only runs of this enrichment. The list needs a table and shows the enrichments of its default branch; for another branch, take the ID from Enrichment: Get Many. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	},
	{
		displayName: 'Started by Me',
		name: 'startedByMe',
		type: 'boolean',
		default: false,
		description: 'Whether to return only runs that the owner of the API key started',
	},
	{
		displayName: 'Statuses',
		name: 'statuses',
		type: 'multiOptions',
		options: [
			{ name: 'Cancelled', value: 'cancelled' },
			{ name: 'Completed', value: 'completed' },
			{ name: 'Completed With Errors', value: 'completed_with_errors' },
			{ name: 'Expired', value: 'expired' },
			{ name: 'Failed', value: 'failed' },
			{ name: 'Paused', value: 'paused' },
			{ name: 'Queued', value: 'queued' },
			{ name: 'Running', value: 'running' },
		],
		default: [],
		description:
			'Only runs with these statuses, all when empty. Queued, running and paused runs have not ended.',
	},
];

export const description: INodeProperties[] = showFor(
	'run',
	['getAll'],
	[
		{
			...tableLocator,
			required: false,
			description: 'Only runs of this table. Leave it empty for the runs of all tables.',
		},
		...pagination,
		...outputProperties,
		{
			displayName: 'Filters',
			name: 'filters',
			type: 'collection',
			placeholder: 'Add Filter',
			default: {},
			options: filters,
		},
	],
);

export const execute = forEachItem(async (ctx, itemIndex) => {
	const output = readOutput(ctx, itemIndex);
	const enrichmentId = optionTextOf(ctx, itemIndex, {
		collection: 'filters',
		name: 'enrichmentId',
		label: 'Enrichment',
		hint: 'Without it runs of every enrichment would match. Choose an enrichment, or remove it from Filters.',
	});
	const runs = await listItems(ctx, itemIndex, {
		path: '/runs',
		qs: {
			table_id: locatorId(ctx, 'table', itemIndex),
			enrichment_id: enrichmentId,
			started_by_me: ctx.getNodeParameter('filters.startedByMe', itemIndex, false) || undefined,
			status: textListOf(ctx.getNodeParameter('filters.statuses', itemIndex, [])),
		},
	});
	return runs.map((run) => shownRun(run, output));
});
