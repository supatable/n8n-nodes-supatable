import type { INodeProperties } from 'n8n-workflow';
import type { OperationHandler } from '../types';
import * as create from './create.operation';
import * as remove from './delete.operation';
import * as get from './get.operation';
import * as getAll from './getAll.operation';
import * as restore from './restore.operation';
import * as update from './update.operation';

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['table'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				annotations: { effect: 'write', destructive: false, idempotent: false },
				description: 'Create a table with its fields (columns)',
				action: 'Create a table',
			},
			{
				name: 'Delete',
				value: 'delete',
				annotations: { effect: 'write', destructive: true, idempotent: true },
				description: 'Delete a table with all its rows. Restore brings it back for a time.',
				action: 'Delete a table',
			},
			{
				name: 'Get',
				value: 'get',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description: 'Get a table with its fields (columns) and branches',
				action: 'Get a table',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description: 'List tables, with fields (columns) and views when needed',
				action: 'Get many tables',
			},
			{
				name: 'Restore',
				value: 'restore',
				annotations: { effect: 'write', destructive: false, idempotent: true },
				description: 'Bring a deleted table back with its rows',
				action: 'Restore a table',
			},
			{
				name: 'Update',
				value: 'update',
				annotations: { effect: 'write', destructive: true, idempotent: true },
				description: 'Change the name or description of a table',
				action: 'Update a table',
			},
		],
		default: 'getAll',
	},
	...create.description,
	...remove.description,
	...get.description,
	...getAll.description,
	...restore.description,
	...update.description,
];

export const operations: Record<string, OperationHandler> = {
	create: create.execute,
	delete: remove.execute,
	get: get.execute,
	getAll: getAll.execute,
	restore: restore.execute,
	update: update.execute,
};
