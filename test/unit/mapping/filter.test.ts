import type { IDataObject, INode } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { showFor } from '../../../nodes/Supatable/descriptions/common';
import {
	filterProperties,
	matchFilter,
	readSelection,
	readSort,
	sortProperty,
	statusesProperty,
} from '../../../nodes/Supatable/helpers/filter';
import { RowStatusValues } from '../../../nodes/Supatable/generated/contract';
import { failureOf } from '../../helpers/index.mts';

const node = { name: 'Supatable', type: 'supatable', typeVersion: 1 } as INode;
const select = (parameters: IDataObject, options = {}) =>
	readSelection(node, (name, fallback) => parameters[name] ?? fallback, options, 4);
const rules = (...rule: IDataObject[]) => ({ filterBy: 'rules', filterRules: { rule } });
const ruleOf = (rule: IDataObject) => select(rules({ field: 'f_a', ...rule })).filter?.rules[0];

describe('which rows', () => {
	it('all of them by default, with the search and the statuses', () => {
		expect(select({})).toEqual({});
		const options = { search: 'north', statuses: ['active', 'staging'] };
		expect(select({}, options)).toEqual(options);
		expect(select({}, { search: '', statuses: [] })).toEqual({ statuses: [] });
	});

	it('those of a view', () => {
		expect(select({ filterBy: 'view', viewId: ' view-1 ' })).toEqual({ view_id: 'view-1' });
	});

	it('those of a view that also match rules or a filter in JSON', () => {
		const view = { filterBy: 'view', viewId: 'view-1' };
		const filter = { mode: 'all', rules: [{ field: 'f_a', op: 'empty' }] };
		const filterRules = { rule: filter.rules };
		const narrowed = { view_id: 'view-1', filter };
		expect(select({ ...view, narrowBy: 'rules', filterRules })).toEqual(narrowed);
		expect(select({ ...view, narrowBy: 'json', filterJson: filter })).toEqual(narrowed);
		expect(select({ ...view, narrowBy: 'none', filterRules })).toEqual({ view_id: 'view-1' });
	});

	it('those of rules', () => {
		const given = rules({ field: 'f_a', op: 'eq', value: 'x' }, { field: 'f_b', op: 'empty' });
		expect(select({ ...given, filterMode: 'any' })).toEqual({
			filter: {
				mode: 'any',
				rules: [
					{ field: 'f_a', op: 'eq', value: 'x' },
					{ field: 'f_b', op: 'empty' },
				],
			},
		});
	});

	it('those of a filter in JSON, as text or as an object', () => {
		const filter = { mode: 'all', rules: [{ field: 'Email', op: 'not_empty' }] };
		expect(select({ filterBy: 'json', filterJson: filter })).toEqual({ filter });
		const text = JSON.stringify(filter);
		expect(select({ filterBy: 'json', filterJson: text })).toEqual({ filter });
	});

	it.each([
		['No view', { filterBy: 'view' }],
		['not the ID of a view', { filterBy: 'view', viewId: 'a b' }],
		['no rules', { filterBy: 'rules' }],
		['no rules', rules()],
		['no rules', { filterBy: 'view', viewId: 'view-1', narrowBy: 'rules' }],
		['Rule 2', rules({ field: 'f_a', op: 'empty' }, { field: 'f_a', op: '' })],
		['Rule 1', rules({ field: '', op: 'empty' })],
		['not valid', { filterBy: 'json' }],
		['not valid', { filterBy: 'json', filterJson: '{' }],
		['not valid', { filterBy: 'json', filterJson: 'null' }],
		['not valid', { filterBy: 'json', filterJson: '{}' }],
		['not valid', { filterBy: 'json', filterJson: { mode: 'all', rules: [] } }],
	])('never all rows by mistake: %s', async (text, parameters) => {
		const error = await failureOf((async () => select(parameters))());
		expect(error.message).toContain(text);
		expect(error).toMatchObject({ context: { itemIndex: 4 } });
	});
});

describe('a rule', () => {
	it.each([
		['a, b ,', ['a', 'b']],
		['["a, b", "c"]', ['a, b', 'c']],
		[
			['a', 1],
			['a', '1'],
		],
		['[broken', ['[broken']],
		[7, ['7']],
		[null, []],
	])('has a list for %j', (value, expected) => {
		expect(ruleOf({ op: 'has_any', value })).toEqual({
			field: 'f_a',
			op: 'has_any',
			value: expected,
		});
	});

	it('has both ends only for between', () => {
		const ends = { value: 1, value2: '5' };
		expect(ruleOf({ op: 'between', ...ends })).toEqual({ field: 'f_a', op: 'between', ...ends });
		expect(ruleOf({ op: 'gt', ...ends })).toEqual({ field: 'f_a', op: 'gt', value: 1 });
	});

	it('has no value for operators that take none, also when one was typed before', () => {
		for (const op of ['true', 'false', 'empty', 'not_empty']) {
			expect(ruleOf({ op, value: 'x', value2: 'y' })).toEqual({ field: 'f_a', op });
		}
	});

	it('keeps an empty value, so that the API can refuse it', () => {
		expect(ruleOf({ op: 'eq', value: '' })).toMatchObject({ value: '' });
		expect(ruleOf({ op: 'eq' })).toMatchObject({ value: null });
		expect(ruleOf({ op: 'after', value: new Date(0) })).toMatchObject({
			value: '1970-01-01T00:00:00.000Z',
		});
	});
});

describe('sort', () => {
	it('is ascending by default and keeps an emptied list', () => {
		const rule = [{ field: 'f_a' }, { field: 'f_b', direction: 'desc' as const }];
		expect(readSort(node, { rule })).toEqual([{ field: 'f_a', direction: 'asc' }, rule[1]]);
		expect(readSort(node, { rule: [] })).toEqual([]);
		expect(readSort(node, {})).toBeUndefined();
		expect(readSort(node, undefined)).toBeUndefined();
	});

	it('takes 3 fields and no empty one', () => {
		const fields = (count: number) => Array.from({ length: count }, () => ({ field: 'f_a' }));
		expect(readSort(node, { rule: fields(3) })).toHaveLength(3);
		expect(() => readSort(node, { rule: fields(4) })).toThrow('up to 3');
		expect(() => readSort(node, { rule: [{ field: 'f_a' }, {}] })).toThrow('Sort field 2');
	});
});

it('compares booleans by operator when rows are matched by columns', () => {
	const { rules: made } = matchFilter({ f_a: 'x', f_n: 0, f_yes: true, f_no: false });
	expect(made).toEqual([
		{ field: 'f_a', op: 'eq', value: 'x' },
		{ field: 'f_n', op: 'eq', value: 0 },
		{ field: 'f_yes', op: 'true' },
		{ field: 'f_no', op: 'false' },
	]);
});

describe('the parameters', () => {
	it('are shown for the operations they are asked for', () => {
		const properties = showFor('row', ['getAll'], filterProperties);
		const shown = properties.map(({ name, displayOptions }) => [name, displayOptions?.show]);
		const show = { resource: ['row'], operation: ['getAll'] };
		const view = { ...show, filterBy: ['view'] };
		expect(shown).toEqual([
			['filterBy', show],
			['viewId', view],
			['narrowBy', view],
			['filterMode', { ...show, filterBy: ['rules'] }],
			['filterRules', { ...show, filterBy: ['rules'] }],
			['filterJson', { ...show, filterBy: ['json'] }],
			['filterMode', { ...view, narrowBy: ['rules'] }],
			['filterRules', { ...view, narrowBy: ['rules'] }],
			['filterJson', { ...view, narrowBy: ['json'] }],
		]);
	});

	it('offer every status and the parts that the readers use', () => {
		const values = statusesProperty.options?.map((entry) => 'value' in entry && entry.value);
		expect(values).toHaveLength(RowStatusValues.length);
		expect(values).toEqual(expect.arrayContaining([...RowStatusValues]));
		expect(sortProperty.options).toMatchObject([{ name: 'rule' }]);
	});
});
