import type { INodeProperties } from 'n8n-workflow';
import type { OperationHandler } from '../types';
import * as create from './create.operation';
import * as remove from './delete.operation';
import * as getAll from './getAll.operation';

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['workbook'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				annotations: { effect: 'write', destructive: false, idempotent: false },
				description: 'Create an empty workbook. Add tables with Table: Create.',
				action: 'Create a workbook',
			},
			{
				name: 'Delete',
				value: 'delete',
				annotations: { effect: 'write', destructive: true, idempotent: true },
				description: 'Delete a workbook and the tables that are only in it',
				action: 'Delete a workbook',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description: 'List workbooks with their tables',
				action: 'Get many workbooks',
			},
		],
		default: 'getAll',
	},
	...create.description,
	...remove.description,
	...getAll.description,
];

export const operations: Record<string, OperationHandler> = {
	create: create.execute,
	delete: remove.execute,
	getAll: getAll.execute,
};
