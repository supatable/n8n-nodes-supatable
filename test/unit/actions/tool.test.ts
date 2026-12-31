import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { apiError, problemOf } from '../../../nodes/Supatable/helpers/errors';
import { isTool, toolError, toolOutput } from '../../../nodes/Supatable/helpers/tool';
import { Supatable } from '../../../nodes/Supatable/Supatable.node';
import { executeContext, failureOf, problem } from '../../helpers/index.mts';

const ordinary = executeContext().context;
const tool = executeContext({ node: { type: 'n8n-nodes-supatable.supatableTool' } }).context;

function withToolExecution(value: (() => boolean) | undefined): IExecuteFunctions {
	return new Proxy(executeContext().context, {
		get: (target, property, receiver) =>
			property === 'isToolExecution' ? value : Reflect.get(target, property, receiver),
	}) as IExecuteFunctions;
}

const flagged = withToolExecution(() => true);

describe('isTool', () => {
	it('is true for a node type ending in Tool', () => {
		expect(isTool(tool)).toBe(true);
	});

	it('is true when isToolExecution answers true', () => {
		expect(isTool(flagged)).toBe(true);
	});

	it('is false otherwise', () => {
		expect(isTool(ordinary)).toBe(false);
		expect(isTool(withToolExecution(undefined))).toBe(false);
	});
});

describe('toolError', () => {
	const node = ordinary.getNode();
	const toolNode = tool.getNode();

	it('leaves the error unchanged for the ordinary node type', () => {
		const error = apiError(node, problem('not_found', { detail: 'Row was deleted.' }));
		const before = error.message;
		expect(toolError(ordinary, error)).toBe(error);
		expect(error.message).toBe(before);
	});

	it('puts the description into the message for a tool node and keeps the problem', () => {
		const error = apiError(
			toolNode,
			problem('not_found', { title: 'Not found.', detail: 'The row does not exist.' }),
		);
		const description = error.description ?? '';
		expect(toolError(tool, error)).toBe(error);
		expect(error.message).toBe(`Not found. ${description}`);
		expect(error.message).toContain('The row does not exist.');
		expect(problemOf(error)?.code).toBe('not_found');
	});

	it('also includes the description when isToolExecution answers true', () => {
		const error = new NodeOperationError(flagged.getNode(), 'The Row ID is empty', {
			description: 'Choose a row.',
		});
		expect(toolError(flagged, error)).toBe(error);
		expect(error.message).toBe('The Row ID is empty. Choose a row.');
	});

	it('adds a full stop only when the title has no ending punctuation', () => {
		const plain = new NodeOperationError(toolNode, 'The Row ID is empty', {
			description: 'Choose a row.',
		});
		expect(toolError(tool, plain)).toBe(plain);
		expect(plain.message).toBe('The Row ID is empty. Choose a row.');

		const question = new NodeOperationError(toolNode, 'Delete this row?', {
			description: 'Confirm first.',
		});
		expect(toolError(tool, question).message).toBe('Delete this row? Confirm first.');
	});

	it('leaves an error without a description unchanged', () => {
		const without = new NodeOperationError(toolNode, 'Limit must be a whole number of 1 or more');
		expect(toolError(tool, without)).toBe(without);
		expect(without.message).toBe('Limit must be a whole number of 1 or more');

		const nulled = new NodeOperationError(toolNode, 'No detail here');
		nulled.description = null;
		expect(toolError(tool, nulled)).toBe(nulled);
		expect(nulled.message).toBe('No detail here');
	});

	it('does not append the description a second time', () => {
		const error = new NodeOperationError(toolNode, 'The Row ID is empty', {
			description: 'Choose a row.',
		});
		toolError(tool, error);
		const once = error.message;
		expect(toolError(tool, error)).toBe(error);
		expect(error.message).toBe(once);
	});

	it('leaves an ordinary Error unchanged', () => {
		const error = new Error('something went wrong');
		expect(toolError(tool, error)).toBe(error);
		expect(error.message).toBe('something went wrong');
	});
});

describe('toolOutput', () => {
	it('gives a message for a tool with no items', () => {
		const expected = [{ json: { message: 'There are no results.' }, pairedItem: { item: 0 } }];
		expect(toolOutput(tool, [])).toEqual(expected);
		expect(toolOutput(flagged, [])).toEqual(expected);
	});

	it('returns the same array for a tool with items', () => {
		const items: INodeExecutionData[] = [{ json: { id: 'row_1' }, pairedItem: { item: 0 } }];
		expect(toolOutput(tool, items)).toBe(items);
	});

	it('returns the same empty array for the ordinary node', () => {
		const empty: INodeExecutionData[] = [];
		expect(toolOutput(ordinary, empty)).toBe(empty);
	});
});

describe('tool execution errors', () => {
	const parameters = { resource: 'row', operation: 'get', tableId: 'cfg_1', rowId: '' };

	it('includes the description in the error message only when run as a tool node', async () => {
		const { context: toolContext } = executeContext({
			node: { type: 'n8n-nodes-supatable.supatableTool' },
			parameters,
		});
		const failure = await failureOf(new Supatable().execute.call(toolContext));
		expect(failure).toBeInstanceOf(NodeOperationError);
		expect(failure.description).toBeTruthy();
		expect(failure.message).toBe(`The Row ID is empty. ${failure.description}`);

		const { context: ordinaryContext } = executeContext({
			node: { type: 'n8n-nodes-supatable.supatable' },
			parameters,
		});
		const ordinaryError = await failureOf(new Supatable().execute.call(ordinaryContext));
		expect(ordinaryError).toBeInstanceOf(NodeOperationError);
		expect(ordinaryError.message).toBe('The Row ID is empty');
	});
});
