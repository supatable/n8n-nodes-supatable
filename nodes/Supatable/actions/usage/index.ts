import type { INodeProperties } from 'n8n-workflow';
import type { OperationHandler } from '../types';
import * as get from './get.operation';

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['usage'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description:
					'Get the balances of the team for the month and the day, the number of rows and the active runs',
				action: 'Get the usage of the team',
			},
		],
		default: 'get',
	},
];

export const operations: Record<string, OperationHandler> = { get: get.execute };
