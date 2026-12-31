import type { INodeParameters } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Field, FieldType } from '../../../nodes/Supatable/generated/contract';
import { FilterOpValues } from '../../../nodes/Supatable/generated/contract';
import type { MapperField } from '../../../nodes/Supatable/helpers/mapping';
import { listSearch } from '../../../nodes/Supatable/methods/listSearch';
import { loadOptions } from '../../../nodes/Supatable/methods/loadOptions';
import { resourceMapping } from '../../../nodes/Supatable/methods/resourceMapping';
import type { StubServer } from '../../helpers/index.mts';
import { failureOf, loadOptionsContext, problemReply, startStub } from '../../helpers/index.mts';
import { field, inRule } from './support';

let stub: StubServer;

beforeEach(async () => {
	stub = await startStub();
});
afterEach(async () => await stub.close());

const TABLE = { tableId: 'cfg_1' };
const contextOf = (parameters: INodeParameters = TABLE) =>
	loadOptionsContext({ ...stub.connection(), parameters }).context;
const replyFields = (...data: Field[]) =>
	stub.reply({ body: { data, schema_version: 1, branch_id: 'brn_1' } });
const columnsOf = async (method: keyof typeof resourceMapping, ...fields: Field[]) => {
	replyFields(...fields);
	const { fields: columns } = await resourceMapping[method].call(contextOf());
	return columns as MapperField[];
};
const names = (columns: MapperField[], isIn: (column: MapperField) => boolean | undefined) =>
	columns.filter(isIn).map(({ id }) => id);

describe('without a table', () => {
	it.each(Object.entries(loadOptions))('%s asks for nothing', async (name, method) => {
		const options = await method.call(contextOf({ tableId: '' }));
		expect(options).toHaveLength(name === 'getFilterOperators' ? FilterOpValues.length : 0);
		expect(stub.requests).toHaveLength(0);
	});

	it.each(Object.entries(resourceMapping))('%s returns no fields', async (_, method) => {
		const answer = await method.call(contextOf({}));
		expect(answer).toEqual({ fields: [] });
		expect(answer).not.toHaveProperty('emptyFieldsNotice');
	});
});

describe('operators', () => {
	const operators = async (name: string) =>
		(await loadOptions.getFilterOperators.call(inRule(contextOf(), name))).map(
			({ value }) => value,
		);

	it('are those of the field, by ID or name', async () => {
		replyFields(field('f_n', { name: 'Size', filter_ops: ['eq', 'gt'] }));
		expect(await operators('f_n')).toEqual(['eq', 'gt']);
		expect(await operators('size')).toEqual(['eq', 'gt']);
		expect(await operators('={{ $json.field }}')).toEqual(FilterOpValues);
	});

	it('are known for the values of the system', async () => {
		expect(await operators('id')).toEqual(['eq', 'neq', 'any', 'none']);
		expect(await operators('updated_at')).toContain('on_or_after');
		expect(await operators('created_at')).not.toContain('empty');
		expect(stub.requests).toHaveLength(0);
	});

	it('all have a name', async () => {
		const options = await loadOptions.getFilterOperators.call(inRule(contextOf(), ''));
		for (const { name, value } of options) expect(name).not.toBe(value);
		expect(new Set(options.map(({ name }) => name)).size).toBe(FilterOpValues.length);
	});
});

describe('the mapper', () => {
	it.each<[FieldType, string]>([
		['text', 'string'],
		['url', 'string'],
		['number', 'number'],
		['boolean', 'boolean'],
		['date', 'dateTime'],
		['datetime', 'dateTime'],
		['multi_select', 'array'],
		['relation', 'array'],
		['something_new', 'string'],
	])('has for %s the input %s', async (type, input) => {
		const [column] = await columnsOf('getCreateColumns', field('f_a', { type }));
		expect(column).toMatchObject({ type: input, fieldType: type });
	});

	it('offers the choices of a select by label, and text when there are none', async () => {
		const choices = [{ id: 'opt_1', label: 'Lead', color: null }];
		const [filled, open] = await columnsOf(
			'getCreateColumns',
			field('f_a', { type: 'select', choices }),
			field('f_b', { type: 'select' }),
		);
		expect(filled).toMatchObject({ type: 'options', options: [{ name: 'Lead', value: 'opt_1' }] });
		expect(open).toMatchObject({ type: 'string' });
	});

	const table = [
		field('f_must', { required: true }),
		field('f_key', { is_key: true }),
		field('f_yes', { type: 'boolean', filter_ops: ['true', 'false'] }),
		field('f_score', { type: 'formula', writable: false, required: true }),
	];

	it('for Create asks for required fields and hides read-only ones', async () => {
		const columns = await columnsOf('getCreateColumns', ...table);
		expect(names(columns, (column) => column.required)).toEqual(['f_must']);
		expect(names(columns, (column) => column.display)).toEqual(['f_must', 'f_key', 'f_yes']);
		expect(names(columns, (column) => column.canBeUsedToMatch)).toEqual([]);
	});

	it('for Update matches on the Row ID or on what the API can compare', async () => {
		const columns = await columnsOf('getUpdateColumns', ...table);
		expect(names(columns, (column) => column.required)).toEqual([]);
		expect(names(columns, (column) => column.defaultMatch)).toEqual(['id']);
		expect(names(columns, (column) => column.canBeUsedToMatch)).toEqual([
			'id',
			'f_must',
			'f_key',
			'f_yes',
		]);
		const partial = await columnsOf(
			'getUpdateColumns',
			field('f_half', { type: 'boolean', filter_ops: ['true'] }),
			field('f_ro', { type: 'boolean', writable: false, filter_ops: ['true', 'false'] }),
		);
		expect(names(partial, (column) => column.canBeUsedToMatch)).toEqual(['id']);
	});

	it('for Create or Update proposes the key field and offers what the API can compare', async () => {
		const columns = await columnsOf('getUpsertColumns', ...table);
		expect(names(columns, (column) => column.required)).toEqual([]);
		expect(names(columns, (column) => column.defaultMatch)).toEqual(['f_key']);
		expect(names(columns, (column) => column.canBeUsedToMatch)).toEqual(['id', 'f_must', 'f_key']);
		const keyless = await columnsOf('getUpsertColumns', field('f_a'));
		expect(names(keyless, (column) => column.defaultMatch)).toEqual(['id']);
	});

	it('hides a switch until it is added, unless it is needed', async () => {
		const switches = [
			field('f_free', { type: 'boolean' }),
			field('f_must', { type: 'boolean', required: true }),
		];
		const hidden = (column: MapperField) => column.removed;
		expect(names(await columnsOf('getCreateColumns', ...switches), hidden)).toEqual(['f_free']);
		expect(names(await columnsOf('getUpdateColumns', ...switches), hidden)).toEqual([
			'f_free',
			'f_must',
		]);
	});

	it.each(['getUpdateColumns', 'getUpsertColumns'] as const)(
		'%s calls the system Row ID column "Row ID (system)" when a field has the same name',
		async (method) => {
			const colliding = await columnsOf(
				method,
				field('f_row_id', { name: 'Row ID' }),
				field('f_company', { name: 'Company' }),
			);
			expect(colliding.find(({ id }) => id === 'id')).toMatchObject({
				id: 'id',
				displayName: 'Row ID (system)',
			});
			expect(colliding.find(({ id }) => id === 'f_row_id')?.displayName).toBe('Row ID');

			const trimmed = await columnsOf(method, field('f_row_id', { name: '  row id  ' }));
			expect(trimmed.find(({ id }) => id === 'id')).toMatchObject({
				id: 'id',
				displayName: 'Row ID (system)',
			});
			expect(trimmed.find(({ id }) => id === 'f_row_id')?.displayName).toBe('  row id  ');

			const plain = await columnsOf(method, field('f_company', { name: 'Company' }));
			expect(plain.find(({ id }) => id === 'id')).toMatchObject({
				id: 'id',
				displayName: 'Row ID',
			});
		},
	);

	it.each(Object.entries(resourceMapping))(
		'%s returns no emptyFieldsNotice when the table has fields',
		async (_, method) => {
			replyFields(...table);
			const answer = await method.call(contextOf());
			expect(answer.fields.length).toBeGreaterThan(0);
			expect(answer).not.toHaveProperty('emptyFieldsNotice');
		},
	);
});

it('sends the branch and shows the error of the API', async () => {
	replyFields(field('f_a'));
	await loadOptions.getFields.call(contextOf({ ...TABLE, options: { branchId: 'brn_2' } }));
	expect(stub.requests[0]?.path).toBe('/tables/cfg_1/fields?branch_id=brn_2');
	stub.reply(problemReply('not_found'));
	const error = await failureOf(loadOptions.getFields.call(contextOf()));
	expect(error).toMatchObject({ httpCode: '404' });
});

describe('duplicate names in lists', () => {
	const me = { body: { team: { console_url: 'https://eu.app.supatable.co/t/demo' } } };
	const pageOf = (data: object[]) => ({ body: { data, has_more: false, next_cursor: null } });

	it('adds IDs only behind repeated table, workbook and view names', async () => {
		stub.reply(
			pageOf([
				{ id: 'cfg_1', name: 'Companies' },
				{ id: 'cfg_2', name: 'Companies' },
				{ id: 'cfg_3', name: 'Contacts' },
			]),
			me,
		);
		expect(
			(await listSearch.searchTables.call(contextOf())).results.map(({ name }) => name),
		).toEqual(['Companies (cfg_1)', 'Companies (cfg_2)', 'Contacts']);

		stub.reply(
			pageOf([
				{ id: 'wbk_1', name: 'Sales', tables: [] },
				{ id: 'wbk_2', name: 'Sales', tables: [] },
				{ id: 'wbk_3', name: 'Ops', tables: [] },
			]),
			me,
		);
		expect(
			(await listSearch.searchWorkbooks.call(contextOf())).results.map(({ name }) => name),
		).toEqual(['Sales (wbk_1)', 'Sales (wbk_2)', 'Ops']);

		stub.reply(
			{
				body: {
					data: [
						{ id: 'v_1', name: 'Leads', usable: true },
						{ id: 'v_2', name: 'Leads', usable: true },
						{ id: 'v_3', name: 'All', usable: true },
					],
				},
			},
			me,
		);
		expect(
			(await listSearch.searchViews.call(contextOf())).results.map(({ name }) => name),
		).toEqual(['Leads (v_1)', 'Leads (v_2)', 'All']);
	});

	it('adds IDs only behind repeated enrichment, branch and colliding field names', async () => {
		stub.reply(
			pageOf([
				{ id: 'flow_1', name: 'Enrich', starts_from: 'rows', sends_to: [], problem: null },
				{ id: 'flow_2', name: 'Enrich', starts_from: 'rows', sends_to: [], problem: null },
				{ id: 'flow_3', name: 'Find email', starts_from: 'rows', sends_to: [], problem: null },
			]),
		);
		expect((await loadOptions.getEnrichments.call(contextOf())).map(({ name }) => name)).toEqual([
			'Enrich (flow_1)',
			'Enrich (flow_2)',
			'Find email',
		]);

		stub.reply({
			body: {
				branches: [
					{ id: 'brn_1', name: 'main', is_default: true },
					{ id: 'brn_2', name: 'draft', is_default: false },
					{ id: 'brn_3', name: 'draft', is_default: false },
				],
			},
		});
		expect((await loadOptions.getBranches.call(contextOf())).map(({ name }) => name)).toEqual([
			'main (Default)',
			'draft (brn_2)',
			'draft (brn_3)',
		]);

		replyFields(field('f_row_id', { name: 'Row ID' }), field('f_company', { name: 'Company' }));
		expect(
			(await loadOptions.getFilterableFields.call(contextOf())).map(({ name }) => name),
		).toEqual(['Row ID (f_row_id)', 'Company', 'Created At', 'Updated At', 'Row ID (id)']);
	});
});
