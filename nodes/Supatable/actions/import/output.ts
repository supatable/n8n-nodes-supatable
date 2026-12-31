import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { deepCopy } from 'n8n-workflow';
import { choiceOf } from '../../descriptions/choice';
import type { Import } from '../../generated/contract';
import { idsIn } from '../run/requests';

type Output = { fields: readonly string[] | 'all' };

const SIMPLE_FIELDS = [
	'id',
	'status',
	'rows_total',
	'rows_processed',
	'created',
	'updated',
	'unchanged',
	'failed',
	'failure_reason',
	'poll_after_seconds',
] as const satisfies readonly (keyof Import)[];

const LABELS: Record<Exclude<keyof Import, 'id'>, string> = {
	branch_id: 'Branch ID',
	completed_at: 'Completed At',
	created: 'Created',
	created_at: 'Created At',
	failed: 'Failed',
	failure_reason: 'Failure Reason',
	mode: 'Mode',
	poll_after_seconds: 'Poll After Seconds',
	results_until: 'Results Until',
	rows_processed: 'Rows Processed',
	rows_total: 'Rows Total',
	started_at: 'Started At',
	status: 'Status',
	table_id: 'Table ID',
	unchanged: 'Unchanged',
	updated: 'Updated',
};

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
			{ name: 'Raw', value: 'raw', description: 'All fields of an import' },
			{
				name: 'Selected Fields',
				value: 'selected',
				description: 'The ID and the fields you choose',
			},
			{
				name: 'Simplified',
				value: 'simplified',
				description: 'The most useful fields of an import',
			},
		],
		default: 'simplified',
		description: 'How much of an import the AI agent gets',
	},
	{
		displayName: 'Fields to Return',
		name: 'outputFields',
		type: 'multiOptions',
		displayOptions: { show: { '@tool': [true], output: ['selected'] } },
		options: Object.entries(LABELS).map(([value, name]) => ({ name, value })),
		default: ['status'],
		description: 'What the AI agent gets of an import. The ID is always there.',
	},
];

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

export function shownImport(job: IDataObject, { fields }: Output): IDataObject {
	if (fields === 'all') return deepCopy(job);
	const known = fields.filter((name) => name in job);
	return deepCopy(Object.fromEntries(known.map((name) => [name, job[name]])));
}
