import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { deepCopy } from 'n8n-workflow';
import { choiceOf } from '../../descriptions/choice';
import type { Run } from '../../generated/contract';
import { idsIn } from './requests';

type Output = { fields: readonly string[] | 'all' };

/** The most useful first. `poll_after_seconds` stays, because it says when to read the run again. */
const SIMPLE_FIELDS = [
	'id',
	'status',
	'status_reason',
	'status_message',
	'enrichment_name',
	'rows_total',
	'rows_processed',
	'error_count',
	'created_at',
	'poll_after_seconds',
] as const satisfies readonly (keyof Run)[];

/** Without `id`, which is always there. In the order of the labels. */
const LABELS: Record<Exclude<keyof Run, 'id'>, string> = {
	branch_id: 'Branch ID',
	completed_at: 'Completed At',
	created_at: 'Created At',
	enrichment_id: 'Enrichment ID',
	enrichment_name: 'Enrichment Name',
	error_count: 'Error Count',
	field_ids: 'Field IDs',
	pause_expires_at: 'Pause Expires At',
	pause_requested_at: 'Pause Requested At',
	poll_after_seconds: 'Poll After Seconds',
	progress_at: 'Progress At',
	rows_processed: 'Rows Processed',
	rows_total: 'Rows Total',
	started_at: 'Started At',
	started_by_me: 'Started by Me',
	status: 'Status',
	status_message: 'Status Message',
	status_reason: 'Status Reason',
	table_id: 'Table ID',
	trigger: 'Trigger',
};

/** Simplify in a workflow, and Output with a choice of fields when an AI agent uses the node. */
export const outputProperties: INodeProperties[] = [
	{
		displayName: 'Simplify',
		name: 'simplify',
		type: 'boolean',
		displayOptions: { hide: { '@tool': [true] } },
		default: true,
		description: 'Whether to return a simplified version of the response instead of the raw data',
	},
	{
		displayName: 'Output',
		name: 'output',
		type: 'options',
		displayOptions: { show: { '@tool': [true] } },
		options: [
			{ name: 'Raw', value: 'raw', description: 'All fields of a run' },
			{
				name: 'Selected Fields',
				value: 'selected',
				description: 'The ID and the fields you choose',
			},
			{ name: 'Simplified', value: 'simplified', description: 'The most useful fields of a run' },
		],
		default: 'simplified',
		description: 'How much of a run the AI agent gets',
	},
	{
		displayName: 'Fields to Return',
		name: 'outputFields',
		type: 'multiOptions',
		displayOptions: { show: { '@tool': [true], output: ['selected'] } },
		options: Object.entries(LABELS).map(([value, name]) => ({ name, value })),
		default: ['status'],
		description: 'What the AI agent gets of a run. The ID is always there.',
	},
];

/** `output` is there only in the tool, `simplify` only in the node. */
export function readOutput(ctx: IExecuteFunctions, itemIndex: number): Output {
	const simplify = ctx.getNodeParameter('simplify', itemIndex, true);
	const output = choiceOf(
		ctx.getNode(),
		'Output',
		ctx.getNodeParameter('output', itemIndex, simplify ? 'simplified' : 'raw'),
		['raw', 'selected', 'simplified'] as const,
		{ itemIndex },
	);
	if (output === 'raw') return { fields: 'all' };
	if (output !== 'selected') return { fields: SIMPLE_FIELDS };
	return { fields: ['id', ...idsIn(ctx.getNodeParameter('outputFields', itemIndex, []))] };
}

/** A copy, because items can share one answer. */
export function shownRun(run: IDataObject, { fields }: Output): IDataObject {
	if (fields === 'all') return deepCopy(run);
	const known = fields.filter((name) => name in run);
	return deepCopy(Object.fromEntries(known.map((name) => [name, run[name]])));
}
