import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import type { OperationHandler } from '../types';
import * as cancel from './cancel.operation';
import * as estimate from './estimate.operation';
import * as get from './get.operation';
import * as getAll from './getAll.operation';
import * as pause from './pause.operation';
import * as resume from './resume.operation';
import * as retry from './retry.operation';
import * as start from './start.operation';
import * as undo from './undo.operation';

const choices: INodePropertyOptions[] = [
	{
		name: 'Cancel',
		value: 'cancel',
		annotations: { effect: 'write', destructive: true, idempotent: true },
		description: 'Stop a run. A run that has ended stays as it is.',
		action: 'Cancel a run',
	},
	{
		name: 'Estimate',
		value: 'estimate',
		annotations: { effect: 'read', destructive: false, idempotent: true },
		description:
			'Get the highest cost of a run next to the balances, and which connected apps it sends to (sends_to). Starts nothing.',
		action: 'Estimate a run',
	},
	{
		name: 'Get',
		value: 'get',
		annotations: { effect: 'read', destructive: false, idempotent: true },
		description: 'Get the status and the progress of a run',
		action: 'Get a run',
	},
	{
		name: 'Get Many',
		value: 'getAll',
		annotations: { effect: 'read', destructive: false, idempotent: true },
		description: 'List runs, the newest first',
		action: 'Get many runs',
	},
	{
		name: 'Pause',
		value: 'pause',
		annotations: { effect: 'write', destructive: false, idempotent: true },
		description: 'Stop a running run for now, after the work that is under way',
		action: 'Pause a run',
	},
	{
		name: 'Resume',
		value: 'resume',
		annotations: { effect: 'write', destructive: true, idempotent: true },
		description:
			'Let a paused run go on before its pause_expires_at. Uses credits, and soon pauses again when they are still used up or the plan has no room for rows.',
		action: 'Resume a run',
	},
	{
		name: 'Retry',
		value: 'retry',
		annotations: { effect: 'write', destructive: true, idempotent: false },
		description:
			'Start a new run on rows of a run that has ended. Uses credits. Set Highest Cost to cap spend and Request Key to prevent duplicate runs.',
		action: 'Retry a run',
	},
	{
		name: 'Start',
		value: 'start',
		annotations: { effect: 'write', destructive: true, idempotent: false },
		description:
			'Run an enrichment on rows, or one that adds new rows with No Rows, without waiting for its end. Uses credits. Call Run: Estimate first or set Highest Cost (leave Highest Cost empty with No Rows). Set Request Key to prevent duplicate runs.',
		action: 'Start a run',
	},
	{
		name: 'Undo',
		value: 'undo',
		annotations: { effect: 'write', destructive: true, idempotent: true },
		description:
			'Give rows that a run changed their old values. Credits are not given back. What was sent to a connected app is not taken back.',
		action: 'Undo a run',
	},
];

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['run'] } },
		options: choices,
		default: 'start',
	},
	...cancel.description,
	...estimate.description,
	...get.description,
	...getAll.description,
	...pause.description,
	...resume.description,
	...retry.description,
	...start.description,
	...undo.description,
];

export const operations: Record<string, OperationHandler> = {
	cancel: cancel.execute,
	estimate: estimate.execute,
	get: get.execute,
	getAll: getAll.execute,
	pause: pause.execute,
	resume: resume.execute,
	retry: retry.execute,
	start: start.execute,
	undo: undo.execute,
};
