import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { eachItem, outputItems } from '../helpers/batch';

/**
 * Gets all input items at once, because rows are sent in batches. Every output, errors included, has
 * its `pairedItem`.
 */
export type OperationHandler = (
	this: IExecuteFunctions,
	items: INodeExecutionData[],
) => Promise<INodeExecutionData[]>;

export type ResourceActions = {
	description: INodeProperties[];
	operations: Record<string, OperationHandler>;
};

/** An operation that works on one input item after the other. `work` gives the outputs of an item. */
export const forEachItem = (
	work: (ctx: IExecuteFunctions, itemIndex: number) => Promise<IDataObject[]>,
): OperationHandler =>
	async function () {
		const outcomes = await eachItem(this, async (itemIndex) => await work(this, itemIndex));
		return outputItems(outcomes, (outputs) => outputs);
	};
