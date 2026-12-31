import type { INodeProperties } from 'n8n-workflow';
import type { OperationHandler } from '../types';
import * as cancel from './cancel.operation';
import * as get from './get.operation';
import * as getResults from './getResults.operation';
import * as start from './start.operation';

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['import'] } },
		options: [
			{
				name: 'Cancel',
				value: 'cancel',
				annotations: { effect: 'write', destructive: true, idempotent: true },
				description: 'Stop an import. Rows that it has written stay.',
				action: 'Cancel an import',
			},
			{
				name: 'Get',
				value: 'get',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description: 'Get the status and the counts of an import',
				action: 'Get an import',
			},
			{
				name: 'Get Results',
				value: 'getResults',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description: 'List what came of the rows of an import',
				action: 'Get the results of an import',
			},
			{
				name: 'Start',
				value: 'start',
				annotations: { effect: 'write', destructive: true, idempotent: false },
				description: 'Write many rows in the background, up to 10,000 in one import',
				action: 'Start an import',
			},
		],
		default: 'start',
	},
	...cancel.description,
	...get.description,
	...getResults.description,
	...start.description,
];

export const operations: Record<string, OperationHandler> = {
	cancel: cancel.execute,
	get: get.execute,
	getResults: getResults.execute,
	start: start.execute,
};
