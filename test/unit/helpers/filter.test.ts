import type { INode, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { formsFor } from '../../../nodes/Supatable/descriptions/filterForms';
import { matchFilter, readSelection, readSort } from '../../../nodes/Supatable/helpers/filter';

const node: INode = {
	id: 'node-1',
	name: 'Supatable',
	type: 'n8n-nodes-supatable.supatable',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

const readOf =
	(values: Record<string, unknown>) =>
	(name: string, fallback: unknown): unknown =>
		name in values ? values[name] : fallback;

describe('filter date values', () => {
	it('throws NodeOperationError on invalid JS Date in rule value and value2', () => {
		const badDate = new Date('not-a-date');
		const first = readOf({
			filterBy: 'rules',
			filterMode: 'all',
			filterRules: { rule: [{ field: 'Founded on', op: 'eq', value: badDate }] },
		});
		expect(() => readSelection(node, first, {}, 2)).toThrow(NodeOperationError);
		expect(() => readSelection(node, first, {}, 2)).toThrow('The date in the filter is not valid');

		const second = readOf({
			filterBy: 'rules',
			filterMode: 'all',
			filterRules: {
				rule: [{ field: 'Founded on', op: 'between', value: '2026-01-01', value2: badDate }],
			},
		});
		expect(() => readSelection(node, second, {}, 1)).toThrow(NodeOperationError);
	});

	it('throws NodeOperationError on invalid Luxon DateTime in rule value', () => {
		const invalidLuxon = { toISO: () => null };
		const read = readOf({
			filterBy: 'rules',
			filterMode: 'all',
			filterRules: { rule: [{ field: 'Founded on', op: 'gt', value: invalidLuxon }] },
		});
		expect(() => readSelection(node, read, {}, 0)).toThrow(NodeOperationError);
		expect(() => readSelection(node, read, {}, 0)).toThrow('The date in the filter is not valid');
	});

	it('formats valid JS Date and Luxon DateTime values cleanly', () => {
		const read = readOf({
			filterBy: 'rules',
			filterMode: 'all',
			filterRules: {
				rule: [
					{ field: 'Founded on', op: 'gte', value: new Date('2026-12-24T00:00:00Z') },
					{ field: 'Last contact', op: 'lte', value: { toISO: () => '2026-12-25T10:00:00+01:00' } },
				],
			},
		});
		expect(readSelection(node, read)).toEqual({
			filter: {
				mode: 'all',
				rules: [
					{ field: 'Founded on', op: 'gte', value: '2026-12-24T00:00:00.000Z' },
					{ field: 'Last contact', op: 'lte', value: '2026-12-25T10:00:00+01:00' },
				],
			},
		});
	});

	it('throws NodeOperationError in matchFilter for an invalid Date when node is passed', () => {
		expect(() =>
			matchFilter({ 'Founded on': new Date('not-a-date') as unknown as string }, node, 3),
		).toThrow(NodeOperationError);
	});
});

describe('readSort validation', () => {
	it('refuses updated_at with ascending direction before calling the API', () => {
		expect(() =>
			readSort(node, { rule: [{ field: 'updated_at', direction: 'asc' }] }, 0),
		).toThrow('Updated At can only be sorted descending');
		expect(readSort(node, { rule: [{ field: 'updated_at', direction: 'desc' }] }, 0)).toEqual([
			{ field: 'updated_at', direction: 'desc' },
		]);
	});

	it.each(['id', 'created_at', 'updated_at'])(
		'refuses combining system sort field %s with another sort field',
		(systemField) => {
			expect(() =>
				readSort(
					node,
					{
						rule: [
							{ field: systemField, direction: 'desc' },
							{ field: 'f_company', direction: 'asc' },
						],
					},
					0,
				),
			).toThrow(`System sort field "${systemField}" cannot be combined with other sort fields`);
		},
	);

	it('refuses an unknown filterMode and sort direction with allowed values', () => {
		const read = readOf({
			filterBy: 'rules',
			filterMode: 'both',
			filterRules: { rule: [{ field: 'f_company', op: 'not_empty' }] },
		});
		expect(() => readSelection(node, read, {}, 0)).toThrow('Must Match is not valid');
		try {
			readSelection(node, read, {}, 0);
		} catch (error) {
			expect((error as NodeOperationError).description).toBe('Choose "all" or "any".');
		}
		expect(() =>
			readSort(node, { rule: [{ field: 'f_company', direction: 'up' as 'asc' }] }, 0),
		).toThrow('Direction is not valid');
	});
});

describe('filterForms operator dependencies', () => {
	it.each(['getFilterableFields', 'getViewFilterFields'] as const)(
		'reloads operators for %s when field, table or branch changes',
		(fieldList) => {
			const forms = formsFor((form) => ({ filterBy: [form] }), fieldList);
			const rules = forms.find(({ name }) => name === 'filterRules');
			const group = rules?.options?.[0] as { values?: INodeProperties[] } | undefined;
			const op = group?.values?.find(({ name }) => name === 'op');
			expect(op?.typeOptions?.loadOptionsDependsOn).toEqual([
				'&field',
				'tableId.value',
				'options.branchId',
			]);
		},
	);
});
