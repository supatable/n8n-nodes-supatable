import type { INodeExecutionData, INodeParameters, INodeTypeDescription } from 'n8n-workflow';
import * as row from '../../../nodes/Supatable/actions/row';
import { Supatable } from '../../../nodes/Supatable/Supatable.node';
import type { ExecuteOptions } from '../../helpers/index.mts';
import { executeContext } from '../../helpers/index.mts';

/** The node with the rows as its only resource, so that these tests do not need the registry. */
export const description: INodeTypeDescription = {
	...new Supatable().description,
	properties: [
		{
			displayName: 'Resource',
			name: 'resource',
			type: 'options',
			options: [{ name: 'Row', value: 'row' }],
			default: 'row',
		},
		...row.description,
	],
};

export const byId = (value: string) => ({ __rl: true as const, mode: 'id' as const, value });

/** Executes an operation with one set of parameters for each input item. */
export async function runRow(
	operation: string,
	parameters: INodeParameters | INodeParameters[],
	options: Omit<ExecuteOptions, 'parameters'>,
): Promise<INodeExecutionData[]> {
	const sets = [parameters].flat().map((set) => ({ resource: 'row', operation, ...set }));
	const { context } = executeContext({
		description,
		items: sets.map(() => ({ json: {} })),
		...options,
		parameters: sets as INodeParameters[],
	});
	const handler = row.operations[operation];
	if (!handler) throw new Error(`There is no operation "${operation}".`);
	return await handler.call(context, context.getInputData());
}

export const jsonOf = (outputs: INodeExecutionData[]) => outputs.map(({ json }) => json);
export const pairsOf = (outputs: INodeExecutionData[]) =>
	outputs.map(({ pairedItem }) => (pairedItem as { item: number }).item);
/** Positions in the output that are errors. */
export const errorsOf = (outputs: INodeExecutionData[]) =>
	outputs.flatMap(({ json }, index) => ('error' in json ? [index] : []));
