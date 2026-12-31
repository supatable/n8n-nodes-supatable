import type { INodeProperties } from 'n8n-workflow';
import type { OperationHandler } from '../types';
import * as changeLinks from './changeLinks.operation';
import * as count from './count.operation';
import * as create from './create.operation';
import * as remove from './delete.operation';
import * as get from './get.operation';
import * as getAll from './getAll.operation';
import * as getAllDeleted from './getAllDeleted.operation';
import * as getLinks from './getLinks.operation';
import * as restore from './restore.operation';
import * as update from './update.operation';
import * as upsert from './upsert.operation';

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['row'] } },
		options: [
			{
				name: 'Change Links',
				value: 'changeLinks',
				annotations: { effect: 'write', destructive: true, idempotent: true },
				description: 'Link a row to rows of another table, or remove such links',
				action: 'Change the links of a row',
			},
			{
				name: 'Count',
				value: 'count',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description: 'Count the rows that match a view or a filter',
				action: 'Count rows',
			},
			{
				name: 'Create',
				value: 'create',
				annotations: { effect: 'write', destructive: false, idempotent: false },
				description: 'Create a row for each input item, several in one request',
				action: 'Create a row',
			},
			{
				name: 'Create or Update',
				value: 'upsert',
				annotations: { effect: 'write', destructive: true, idempotent: false },
				description: 'Create a new row, or update the current one if it already exists (upsert)',
				action: 'Create or update a row',
			},
			{
				name: 'Delete',
				value: 'delete',
				annotations: { effect: 'write', destructive: true, idempotent: true },
				description: 'Move a row to Deleted rows of its table. Restore brings it back.',
				action: 'Delete a row',
			},
			{
				name: 'Get',
				value: 'get',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description: 'Get a row by its ID',
				action: 'Get a row',
			},
			{
				name: 'Get Links',
				value: 'getLinks',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description:
					'List the rows that a field of a row links. The count of all links is in Row: Get with Include Linked Row IDs.',
				action: 'Get the links of a row',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description: 'List rows, or find them with a view, a filter or a text',
				action: 'Get many rows',
			},
			{
				name: 'Get Many Deleted',
				value: 'getAllDeleted',
				annotations: { effect: 'read', destructive: false, idempotent: true },
				description: 'List deleted rows, the last deleted first',
				action: 'Get many deleted rows',
			},
			{
				name: 'Restore',
				value: 'restore',
				annotations: { effect: 'write', destructive: false, idempotent: true },
				description: 'Bring a deleted row back with its values and links',
				action: 'Restore a row',
			},
			{
				name: 'Update',
				value: 'update',
				annotations: { effect: 'write', destructive: true, idempotent: true },
				description: 'Change the row with an ID or with certain values',
				action: 'Update a row',
			},
		],
		default: 'getAll',
	},
	...changeLinks.description,
	...count.description,
	...create.description,
	...remove.description,
	...get.description,
	...getAll.description,
	...getAllDeleted.description,
	...getLinks.description,
	...restore.description,
	...update.description,
	...upsert.description,
];

export const operations: Record<string, OperationHandler> = {
	changeLinks: changeLinks.execute,
	count: count.execute,
	create: create.execute,
	delete: remove.execute,
	get: get.execute,
	getAll: getAll.execute,
	getAllDeleted: getAllDeleted.execute,
	getLinks: getLinks.execute,
	restore: restore.execute,
	update: update.execute,
	upsert: upsert.execute,
};
