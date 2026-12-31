import type { INodeProperties } from 'n8n-workflow';
import type { OperationHandler } from '../types';
import * as create from './create.operation';
import * as remove from './delete.operation';
import * as update from './update.operation';

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['view'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				annotations: { effect: 'write', destructive: false, idempotent: false },
				description: 'Save a view of a table with a filter, a sort and visible fields (columns)',
				action: 'Create a view',
			},
			{
				name: 'Delete',
				value: 'delete',
				annotations: { effect: 'write', destructive: true, idempotent: true },
				description: 'Delete a saved view. It cannot be restored. The rows of the table stay.',
				action: 'Delete a view',
			},
			{
				name: 'Update',
				value: 'update',
				annotations: { effect: 'write', destructive: true, idempotent: true },
				description: 'Change the name, filter, sort or visible fields (columns) of a view',
				action: 'Update a view',
			},
		],
		default: 'create',
	},
	...create.description,
	...remove.description,
	...update.description,
];

export const operations: Record<string, OperationHandler> = {
	create: create.execute,
	delete: remove.execute,
	update: update.execute,
};
