import type { INodeProperties } from 'n8n-workflow';
import type { OperationHandler } from '../types';
import * as getAll from './getAll.operation';

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['enrichment'] } },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description: 'List the enrichments of a table, with the reason when one cannot run',
				action: 'Get many enrichments',
			},
		],
		default: 'getAll',
	},
	...getAll.description,
];

export const operations: Record<string, OperationHandler> = { getAll: getAll.execute };
