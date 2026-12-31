import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

/** Whether the node is running as a tool for an AI agent. */
export const isTool = (ctx: IExecuteFunctions): boolean =>
	ctx.getNode().type.endsWith('Tool') ||
	(typeof (ctx as { isToolExecution?: () => boolean }).isToolExecution === 'function' &&
		(ctx as { isToolExecution: () => boolean }).isToolExecution());

/** n8n gives an agent only the message of an error, so a tool node includes the description. */
export function toolError<E>(ctx: IExecuteFunctions, error: E): E {
	if (!isTool(ctx)) return error;
	if (!(error instanceof NodeApiError || error instanceof NodeOperationError)) return error;
	const description = error.description?.trim();
	if (!description || error.message.includes(description)) return error;
	const message = error.message.trim();
	const stop = /[.!?]$/.test(message) ? '' : '.';
	error.message = message ? `${message}${stop} ${description}` : description;
	return error;
}

/** n8n gives an agent "" when a tool returns no items, which looks like a broken tool. */
export function toolOutput(
	ctx: IExecuteFunctions,
	items: INodeExecutionData[],
): INodeExecutionData[] {
	if (items.length > 0 || !isTool(ctx)) return items;
	return [{ json: { message: 'There are no results.' }, pairedItem: { item: 0 } }];
}
