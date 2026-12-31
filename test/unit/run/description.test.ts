import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { NodeHelpers } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import * as enrichment from '../../../nodes/Supatable/actions/enrichment';
import * as run from '../../../nodes/Supatable/actions/run';
import { Supatable } from '../../../nodes/Supatable/Supatable.node';

const { description: node, methods } = new Supatable();

const operationsOf = ([first]: INodeProperties[]) => first.options as INodePropertyOptions[];

const shown = (values: object, type = node) => {
	const parameters = { resource: 'run', rowsBy: 'ids', filterBy: 'view', ...values };
	return run.description
		.filter((item) => NodeHelpers.displayParameter(parameters, item, null, type))
		.map(({ name }) => name);
};

describe('the resources', () => {
	it.each([
		['enrichment', enrichment],
		['run', run],
	])('%s has a handler for each operation', (_, { description, operations }) => {
		const values = operationsOf(description).map(({ value }) => value);
		expect(values).toEqual(Object.keys(operations));
	});

	it('marks start and retry as writes that must not be repeated', () => {
		const marks = operationsOf(run.description).map(({ value, annotations }) => [
			value,
			annotations?.effect,
			annotations?.idempotent,
		]);
		expect(marks).toEqual([
			['cancel', 'write', true],
			['estimate', 'read', true],
			['get', 'read', true],
			['getAll', 'read', true],
			['pause', 'write', true],
			['resume', 'write', true],
			['retry', 'write', false],
			['start', 'write', false],
			['undo', 'write', true],
		]);
	});

	it('uses only lists that exist', () => {
		const all = [...enrichment.description, ...run.description];
		const names = all.flatMap(({ typeOptions }) => typeOptions?.loadOptionsMethod ?? []);
		expect(names).toContain('getRunnableEnrichments');
		expect(Object.keys(methods.loadOptions)).toEqual(expect.arrayContaining(names));
	});
});

describe('the parameters', () => {
	it('shows each name once', () => {
		for (const operation of Object.keys(run.operations)) {
			for (const rowsBy of ['ids', 'selection', 'count']) {
				const names = shown({ operation, rowsBy });
				expect(new Set(names).size).toBe(names.length);
			}
		}
	});

	it('asks for the filter only when rows come from one', () => {
		expect(shown({ operation: 'start' })).not.toContain('filterBy');
		expect(shown({ operation: 'start' })).not.toContain('viewId');
		expect(shown({ operation: 'start', rowsBy: 'selection' })).toEqual(
			expect.arrayContaining(['filterBy', 'viewId']),
		);
		expect(shown({ operation: 'start', rowsBy: 'selection' })).not.toContain('rowIds');
	});

	it.each(['get', 'getAll'])(
		'has Simplify for %s, and Output in the tool for AI agents',
		(operation) => {
			const tool = { ...node, name: `${node.name}Tool` };
			const isOutput = (name: string) => ['simplify', 'output', 'outputFields'].includes(name);
			const inTool = (output: string) => shown({ operation, output }, tool).filter(isOutput);
			expect(shown({ operation, output: 'selected' }).filter(isOutput)).toEqual(['simplify']);
			expect(inTool('simplified')).toEqual(['output']);
			expect(inTool('selected')).toEqual(['output', 'outputFields']);
			const simplify = run.description.find(({ name }) => name === 'simplify');
			expect(simplify).toMatchObject({
				displayName: 'Simplify',
				default: true,
				description:
					'Whether to return a simplified version of the response instead of the raw data',
			});
		},
	);

	it('never offers all rows, and a number of rows only for the estimate', () => {
		const optionsOf = (operation: string, name: string) =>
			run.description
				.filter((item) => item.name === name)
				.find((item) => item.displayOptions?.show?.operation?.includes(operation))
				?.options?.map((option) => (option as INodePropertyOptions).value);
		expect(optionsOf('start', 'filterBy')).toEqual(['json', 'rules', 'view']);
		expect(optionsOf('start', 'rowsBy')).toEqual(['ids', 'selection', 'none']);
		expect(optionsOf('estimate', 'rowsBy')).toEqual(['count', 'ids', 'selection', 'none']);
	});
});
