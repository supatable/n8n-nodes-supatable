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
		displayOptions: { show: { resource: ['field'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				annotations: { effect: 'write', destructive: false, idempotent: false },
				description: 
					'Add a field (column) to a table. This can make a run at work on the table fail, so wait for its end first.',
				action: 'Create a field',
			},
			{
				name: 'Delete',
				value: 'delete',
				annotations: { effect: 'write', destructive: true, idempotent: true },
				description: 
					'Delete a field (column) with its values in every row. This can make a run at work on the table fail, so wait for its end first.',
				action: 'Delete a field',
			},
			{
				name: 'Update',
				value: 'update',
				annotations: { effect: 'write', destructive: true, idempotent: false },
				description: 
					'Change the name, description, rules or choices of a field (column). This can make a run at work on the table fail, so wait for its end first.',
				action: 'Update a field',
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
