import type { INode, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import * as enrichment from './enrichment';
import * as field from './field';
import * as imports from './import';
import * as row from './row';
import * as run from './run';
import * as table from './table';
import type { OperationHandler, ResourceActions } from './types';
import * as usage from './usage';
import * as view from './view';
import * as workbook from './workbook';

type Registered = ResourceActions & { name: string };

/** Every resource of the node, by its value and in the order of the list people see. */
export const RESOURCES: Record<string, Registered> = {
	enrichment: { name: 'Enrichment', ...enrichment },
	field: { name: 'Field', ...field },
	import: { name: 'Import', ...imports },
	row: { name: 'Row', ...row },
	run: { name: 'Run', ...run },
	table: { name: 'Table', ...table },
	usage: { name: 'Usage', ...usage },
	view: { name: 'View', ...view },
	workbook: { name: 'Workbook', ...workbook },
};

export const properties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: Object.entries(RESOURCES).map(([value, { name }]) => ({ name, value })),
		default: 'row',
	},
	...Object.values(RESOURCES).flatMap(({ description }) => description),
];

export function handlerOf(node: INode, resource: string, operation: string): OperationHandler {
	const handler = RESOURCES[resource]?.operations[operation];
	if (handler) return handler;
	throw new NodeOperationError(node, `This node has no operation "${operation}" of "${resource}"`, {
		description: 'Choose the resource and the operation again, or update the package.',
	});
}
