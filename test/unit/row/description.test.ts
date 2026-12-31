import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { NodeHelpers } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import * as imports from '../../../nodes/Supatable/actions/import';
import * as row from '../../../nodes/Supatable/actions/row';
import { resourceMapping } from '../../../nodes/Supatable/methods';
import { Supatable } from '../../../nodes/Supatable/Supatable.node';
import { byId, description } from './node.mts';

const NAMES = [
	'changeLinks',
	'count',
	'create',
	'delete',
	'get',
	'getAll',
	'getAllDeleted',
	'getLinks',
	'restore',
	'update',
	'upsert',
];

const shownFor = (operation: string, more: object = {}): INodeProperties[] => {
	const values = { resource: 'row', operation, returnAll: false, ...more };
	return row.description.filter((item) =>
		NodeHelpers.displayParameter(values, item, null, description),
	);
};
const fullDescription = new Supatable().description;
const shownImport = (mode: 'create' | 'upsert', more: object = {}): INodeProperties[] => {
	const values = { resource: 'import', operation: 'start', mode, ...more };
	return imports.description.filter((item) =>
		NodeHelpers.displayParameter(values, item, null, fullDescription),
	);
};
const optionNames = (operation: string) =>
	(shownFor(operation).find(({ name }) => name === 'options')?.options ?? []).map(
		({ name }) => name,
	);
const list = row.description[0]?.options as INodePropertyOptions[];

describe('the operations', () => {
	it('are those of the list, each with a handler', () => {
		expect(list.map(({ value }) => value).sort()).toEqual(NAMES);
		expect(Object.keys(row.operations).sort()).toEqual(NAMES);
	});

	it('say what they do to the data', () => {
		const having = (key: 'destructive' | 'idempotent') =>
			list.filter(({ annotations }) => annotations?.[key]).map(({ value }) => value);
		const reads = list.filter(({ annotations }) => annotations?.effect === 'read');
		expect(reads.map(({ value }) => value)).toEqual([
			'count',
			'get',
			'getLinks',
			'getAll',
			'getAllDeleted',
		]);
		expect(having('destructive')).toEqual(['changeLinks', 'upsert', 'delete', 'update']);
		expect(having('idempotent').sort()).toEqual(
			NAMES.filter((name) => !/create|upsert/.test(name)),
		);
		expect(list.every(({ action }) => action)).toBe(true);
	});

	it.each(['changeLinks', 'delete', 'update'])(
		'%s says what a version does not see',
		(operation) => {
			const options = shownFor(operation).find(({ name }) => name === 'options')?.options ?? [];
			const version = options.find(({ name }) => name === 'ifVersion') as INodeProperties;
			expect(version.description).toContain('A change of the status does not raise the version.');
		},
	);

	it.each(NAMES)('%s shows a table and every name only once', (operation) => {
		for (const filterBy of ['none', 'view', 'rules', 'json']) {
			const names = shownFor(operation, { filterBy, tableId: byId('cfg_1') }).map(
				({ name }) => name,
			);
			expect(names).toContain('tableId');
			expect(new Set(names).size).toBe(names.length);
		}
	});

	it('have the options of their API call', () => {
		const shared = ['branchId', 'fieldKey'];
		expect(optionNames('create')).toEqual([
			...shared,
			'ignoreFields',
			'requestKey',
			'status',
			'typecast',
		]);
		expect(optionNames('update')).toEqual([
			...shared,
			'ignoreFields',
			'ifVersion',
			'status',
			'typecast',
			'updateAllMatches',
		]);
		expect(optionNames('upsert')).toEqual([
			...shared,
			'ignoreFields',
			'rowId',
			'statusIfCreated',
			'typecast',
		]);
		expect(optionNames('delete')).toEqual(['branchId', 'ifVersion']);
		expect(optionNames('changeLinks')).toEqual(['branchId', 'ifVersion']);
		expect(optionNames('getLinks')).toEqual(['branchId']);
		expect(optionNames('restore')).toEqual(['branchId']);
		expect(optionNames('getAllDeleted')).toEqual([...shared, 'fields']);
		expect(optionNames('get')).toEqual([...shared, 'fields', 'includeCellStates', 'includeLinks']);
		expect(optionNames('getAll')).toEqual([
			...shared,
			'fields',
			'includeCellStates',
			'includeLinks',
			'runId',
			'runRows',
			'search',
			'sort',
			'statuses',
		]);
		expect(optionNames('count')).toEqual(['branchId', 'runId', 'runRows', 'search', 'statuses']);
	});
});

describe('the mapper', () => {
	const listTable = (value: string) => ({ __rl: true as const, mode: 'list' as const, value });
	const mapperOf = (operation: string) =>
		shownFor(operation, { tableId: listTable('cfg_1') }).find(({ name }) => name === 'columns')
			?.typeOptions?.resourceMapper;
	const importMapperOf = (mode: 'create' | 'upsert') =>
		shownImport(mode, { tableId: listTable('cfg_1') }).find(({ name }) => name === 'columns')
			?.typeOptions?.resourceMapper;

	it('has the columns of its operation and matches on several when a row can be found', () => {
		const expected = {
			create: ['add', 'getCreateColumns', false],
			update: ['update', 'getUpdateColumns', true],
			upsert: ['upsert', 'getUpsertColumns', true],
		};
		for (const [operation, parts] of Object.entries(expected)) {
			const { mode, resourceMapperMethod, multiKeyMatch } = mapperOf(operation) ?? {};
			expect([mode, resourceMapperMethod, multiKeyMatch]).toEqual(parts);
			expect(Object.keys(resourceMapping)).toContain(resourceMapperMethod);
		}
	});

	it.each(['create', 'update', 'upsert'])(
		'%s hides the mapper without a table, shows it for a value or expression, and sets noFieldsError',
		(operation) => {
			const columnsFor = (value: string) =>
				shownFor(operation, { tableId: listTable(value) }).filter(({ name }) => name === 'columns');
			expect(columnsFor('')).toHaveLength(0);
			expect(columnsFor('cfg_1')).toHaveLength(1);
			expect(columnsFor('={{ $json.table }}')).toHaveLength(1);
			expect(mapperOf(operation)?.noFieldsError).toBe('This table has no fields yet.');
		},
	);

	it('hides both Import: Start mappers without a table, shows them for a value or expression, and sets noFieldsError', () => {
		for (const mode of ['create', 'upsert'] as const) {
			const columnsFor = (value: string) =>
				shownImport(mode, { tableId: listTable(value) }).filter(({ name }) => name === 'columns');
			expect(columnsFor('')).toHaveLength(0);
			expect(columnsFor('cfg_1')).toHaveLength(1);
			expect(columnsFor('={{ $json.table }}')).toHaveLength(1);
		}
		expect(importMapperOf('create')?.noFieldsError).toBe(
			'This table has no fields that an import can fill.',
		);
		expect(importMapperOf('upsert')?.noFieldsError).toBe(
			'This table has no key field that an import can fill. Set one in Supatable, or use Row: Create or Update.',
		);
	});

	it('explains the matching columns with a hint only when rows are matched', () => {
		expect(mapperOf('create')?.matchingFieldsLabels).toBeUndefined();
		expect(mapperOf('update')?.matchingFieldsLabels?.hint).toBe(
			'The fields that find the row. When you map by hand, they are marked "using to match" below.',
		);
		expect(mapperOf('upsert')?.matchingFieldsLabels?.hint).toBe(
			'The fields that find the row. When you map by hand, they are marked "using to match" below.',
		);
		expect(importMapperOf('create')?.matchingFieldsLabels).toBeUndefined();
		expect(importMapperOf('upsert')?.matchingFieldsLabels?.hint).toBe(
			'The field that finds the row. When you map by hand, it is marked "using to match" below.',
		);
	});

	it.each(['create', 'update', 'upsert'])(
		'%s says when enrichment and flows start',
		(operation) => {
			const help = shownFor(operation, { tableId: listTable('cfg_1') }).find(
				({ name }) => name === 'columns',
			)?.description;
			expect(help).toContain('runs:write');
			expect(help).toContain('can use credits');
		},
	);

	it('shows Ignore Input Fields only for automatic mapping', () => {
		const optionsIn = (mappingMode: string) => {
			const columns = { mappingMode, value: null, matchingColumns: [], schema: [] };
			const parameters = {
				resource: 'row',
				operation: 'create',
				tableId: byId('cfg_1'),
				columns,
				options: { ignoreFields: 'Score' },
			};
			const { properties } = description;
			const full = NodeHelpers.getNodeParameters(
				properties,
				parameters as never,
				true,
				false,
				null,
				description,
			);
			return full?.options;
		};
		expect(optionsIn('autoMapInputData')).toEqual({ ignoreFields: 'Score' });
		expect(optionsIn('defineBelow')).toEqual({});
	});
});

it('Run ID says that the rows without a needed input belong to the run', () => {
	const options = shownFor('getAll').find(({ name }) => name === 'options')?.options ?? [];
	const runId = (options as INodeProperties[]).find(({ name }) => name === 'runId');
	expect(runId?.description).toContain('failed or lacked a needed input');
});
