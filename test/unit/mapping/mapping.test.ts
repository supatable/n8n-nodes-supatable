import type { IDataObject, INodeParameters } from 'n8n-workflow';
import { tryToParseDateTime } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import type { Row, RowWriteResult } from '../../../nodes/Supatable/generated/contract';
import type { MappingOptions } from '../../../nodes/Supatable/helpers/mapping';
import {
	findByIdOrName,
	mapRow,
	ROW_ID,
	rowQuery,
	writtenRow,
} from '../../../nodes/Supatable/helpers/mapping';
import type { ExecuteOptions } from '../../helpers/index.mts';
import { executeContext } from '../../helpers/index.mts';
import { automatic, column, mapper } from './support';

const CREATE: MappingOptions = { operation: 'create' };
const UPDATE: MappingOptions = { operation: 'update' };
const UPSERT: MappingOptions = { operation: 'upsert' };

function map(
	parameters: INodeParameters,
	options: MappingOptions,
	json: IDataObject = {},
	more: ExecuteOptions = {},
) {
	const { context } = executeContext({
		server: 'http://127.0.0.1:9/v1',
		credentials: {},
		parameters,
		items: [{ json }],
		...more,
	});
	return mapRow(context, 0, options);
}

const formOf = (value: IDataObject, schema = Object.keys(value).map((id) => column(id))) =>
	map(mapper(value, schema), CREATE).fields;

describe('define below', () => {
	it('sends 0, false and null, and leaves out what was left empty', () => {
		const value = { f_n: 0, f_b: false, f_clear: null, f_blank: '', f_missing: undefined };
		expect(formOf(value as IDataObject)).toEqual({ f_n: 0, f_b: false, f_clear: null });
	});

	it('uses the ID of a field, so a renamed field stays mapped', () => {
		const schema = [column('f_mail', { displayName: 'Old name' })];
		expect(formOf({ f_mail: 'a@example.com' }, schema)).toEqual({ f_mail: 'a@example.com' });
	});

	it('leaves out a field that was removed from the form', () => {
		const schema = [column('f_a'), column('f_b', { removed: true })];
		expect(formOf({ f_a: 'One', f_b: 'Two' }, schema)).toEqual({ f_a: 'One' });
	});

	it('keeps a number that JSON cannot hold and does not convert text', () => {
		const schema = [column('f_n', { type: 'number' })];
		const text = '12345678901234567.89';
		expect(formOf({ f_n: text }, schema)).toEqual({ f_n: text });
	});

	it.each([
		['["Partner", "Event"]', ['Partner', 'Event']],
		['[]', []],
		[[], []],
		[['opt_1'], ['opt_1']],
		['Partner', 'Partner'],
	])('reads the list %j', (given, expected) => {
		const schema = [column('f_tags', { type: 'array' })];
		expect(formOf({ f_tags: given }, schema)).toEqual({ f_tags: expected });
	});

	it('takes a mapper without values', () => {
		expect(map(mapper(null), CREATE)).toEqual({ fields: {}, match: {}, matchOn: [] });
	});
});

describe('dates of the form', () => {
	const dated = (fieldType: string, value: unknown, timezone = 'Europe/Warsaw') => {
		const schema = [column('f_d', { type: 'dateTime', fieldType })];
		const parameters = mapper({ f_d: value as string }, schema);
		const { context } = executeContext({
			server: 'http://127.0.0.1:9/v1',
			credentials: {},
			parameters,
		});
		context.getTimezone = () => timezone;
		return mapRow(context, 0, CREATE).fields.f_d;
	};

	it.each([
		['2019-04-30T00:00:00', '2019-04-30'],
		['2019-04-30T14:20:00', '2019-04-30'],
		['2019-04-30T00:00:00.000+02:00', '2019-04-30'],
		['2019-04-30', '2019-04-30'],
		['2019-04-30T23:30:00Z', '2019-04-30T23:30:00Z'],
		['30.04.2019', '30.04.2019'],
	])('a date: %s becomes %s', (given, expected) => {
		expect(dated('date', given)).toBe(expected);
	});

	it.each([
		['2026-12-01T09:30:00', '2026-12-01T09:30:00+01:00'],
		['2026-07-01T09:30:00', '2026-07-01T09:30:00+02:00'],
		['2026-12-01T09:30:00-05:00', '2026-12-01T09:30:00-05:00'],
		['01/02/2026', '01/02/2026'],
		['2026-02-31T09:30:00', '2026-02-31T09:30:00'],
	])('a time: %s becomes %s', (given, expected) => {
		expect(dated('datetime', given)).toBe(expected);
	});

	it('takes the zone of the workflow', () => {
		expect(dated('datetime', '2026-12-01T09:30:00', 'America/New_York')).toBe(
			'2026-12-01T09:30:00-05:00',
		);
	});

	it('takes the dates of JavaScript and Luxon', () => {
		const date = new Date('2026-12-01T09:30:00Z');
		expect(dated('datetime', date)).toBe('2026-12-01T09:30:00Z');
		const moment = tryToParseDateTime('2026-12-01T09:30:00+05:30');
		expect(dated('datetime', moment)).toBe('2026-12-01T09:30:00+05:30');
		expect(dated('datetime', new Date('2026-12-01T09:30:00.120Z'))).toBe('2026-12-01T09:30:00.120Z');
	});
});

describe('automatic', () => {
	it('takes `fields` when it is an object, otherwise the item', () => {
		const row = { id: 'itm_1', status: 'active', fields: { Email: 'a@example.com' } };
		expect(map(automatic(), CREATE, row).fields).toEqual({ Email: 'a@example.com' });
		const flat = { Email: 'a@example.com', fields: ['x'] };
		expect(map(automatic(), CREATE, flat).fields).toEqual(flat);
	});

	it('keeps every value as it came and leaves unknown names to the API', () => {
		const json = { Zero: 0, No: false, Clear: null, List: [], Unknown: 'x' };
		expect(map(automatic(), CREATE, json).fields).toEqual(json);
	});

	it('clears with an empty text what cannot hold one, as an empty cell of a sheet', () => {
		const schema = [
			column('f_n', { displayName: 'Employees', fieldType: 'number' }),
			column('f_u', { displayName: 'Website', fieldType: 'url' }),
			column('f_t', { displayName: 'Note', fieldType: 'text' }),
		];
		const json = { employees: '', f_u: '', Note: '', Unknown: '', Website: ' ' };
		const expected = { employees: null, f_u: null, Note: '', Unknown: null, Website: ' ' };
		expect(map(automatic(schema), CREATE, json).fields).toEqual(expected);
		expect(map(automatic(schema), CREATE, { fields: json }).fields).toEqual(expected);
	});

	it('leaves out the ignored fields', () => {
		const options = { ...CREATE, ignoreFields: 'Score, f_logo ,' };
		const json = { Email: 'a@example.com', Score: 1, f_logo: 'x' };
		expect(map(automatic(), options, json).fields).toEqual({ Email: 'a@example.com' });
	});
});

describe('the row to change', () => {
	const schema = [
		column(ROW_ID, { displayName: 'Row ID' }),
		column('f_mail', { displayName: 'E-mail' }),
		column('f_n', { type: 'number' }),
	];

	it('is found by its ID', () => {
		const value = { id: ' itm_1 ', f_n: 5 };
		expect(map(mapper(value, schema, [ROW_ID]), UPDATE)).toEqual({
			fields: { f_n: 5 },
			rowId: 'itm_1',
			match: {},
			matchOn: [],
		});
		const row = { id: 'itm_1', fields: { f_n: 5 } };
		const expected = { rowId: 'itm_1', fields: { f_n: 5 } };
		expect(map(automatic(schema, [ROW_ID]), UPDATE, row)).toMatchObject(expected);
		const flat = map(automatic(schema, [ROW_ID]), UPDATE, { id: 'itm_1', f_n: 5 });
		expect(flat).toMatchObject(expected);
		expect(flat.fields).toEqual({ f_n: 5 });
	});

	it('is found by columns, which are not written again', () => {
		const value = { f_mail: 'a@example.com', f_n: 5 };
		const expected = {
			fields: { f_n: 5 },
			match: { f_mail: 'a@example.com' },
			matchOn: ['f_mail'],
		};
		expect(map(mapper(value, schema, ['f_mail']), UPDATE)).toEqual(expected);
		const parameters = automatic(schema, ['f_mail']);
		for (const name of ['f_mail', 'E-mail', 'e mail']) {
			expect(map(parameters, UPDATE, { [name]: 'a@example.com', f_n: 5 })).toEqual(expected);
		}
	});

	it('can match on 0 and false', () => {
		const row = map(mapper({ f_n: 0, f_b: false }, schema, ['f_n', 'f_b']), UPDATE);
		expect(row.match).toEqual({ f_n: 0, f_b: false });
	});

	it.each([
		['The Row ID is empty', mapper({ id: ' ', f_n: 5 }, schema, [ROW_ID])],
		['has no value', mapper({ f_n: 5 }, schema, ['f_mail'])],
		['has no value', mapper({ f_mail: null, f_n: 5 }, schema, ['f_mail'])],
		['has no value', mapper({ f_n: 5 }, schema, [])],
		['has no value', automatic(schema, ['f_mail'])],
	])('is missing: %s', (text, parameters) => {
		expect(() => map(parameters, UPDATE, { f_n: 5 })).toThrow(text);
	});

	it('keeps the key field in the values of Create or Update', () => {
		const value = { f_mail: 'a@example.com', f_n: 5 };
		expect(map(mapper(value, schema, ['f_mail']), UPSERT)).toEqual({
			fields: value,
			match: { f_mail: 'a@example.com' },
			matchOn: ['f_mail'],
		});
	});

	it('leaves a missing key value and an empty Row ID of Create or Update to the caller', () => {
		const byKey = map(mapper({ f_n: 5 }, schema, ['f_mail']), UPSERT);
		expect(byKey).toEqual({ fields: { f_n: 5 }, match: {}, matchOn: ['f_mail'] });
		const byId = map(mapper({ id: '', f_n: 5 }, schema, [ROW_ID]), UPSERT);
		expect(byId).toEqual({ fields: { f_n: 5 }, match: {}, matchOn: [] });
	});
});

describe('output', () => {
	const row = {
		id: 'itm_1',
		version: 1,
		status: 'active',
		fields: { Email: 'a' },
	} as unknown as Row;
	const result: RowWriteResult = {
		row_id: 'itm_1',
		operation: 'updated',
		status: 'active',
		version: 2,
		row,
		converted_field_ids: ['f_n'],
	};

	it('is the row with what was done', () => {
		expect(writtenRow(result)).toEqual({
			id: 'itm_1',
			version: 2,
			status: 'active',
			operation: 'updated',
			converted_field_ids: ['f_n'],
			fields: { Email: 'a' },
		});
	});

	it('still has the ID when the key may not read rows', () => {
		expect(writtenRow({ ...result, row: null })).toMatchObject({ id: 'itm_1', version: 2 });
	});

	it('has names as keys until IDs are chosen', () => {
		expect(rowQuery({})).toEqual({ field_key: 'name' });
		expect(rowQuery({ fieldKey: 'id', branchId: 'brn_1' })).toEqual({
			field_key: 'id',
			branch_id: 'brn_1',
		});
	});
});

it('an ID wins over a name, and an exact name over a similar one', () => {
	const list = [
		{ id: 'a', name: 'b' },
		{ id: 'b', name: 'First Name' },
		{ id: 'c', name: 'first-name' },
	];
	const find = (text: string) => findByIdOrName(list, text, ({ name }) => name)?.id;
	expect(['b', 'first-name', 'FIRST NAME', '--', 'x'].map(find)).toEqual([
		'b',
		'c',
		'b',
		undefined,
		undefined,
	]);
});

it('letters outside a-z count in a name', () => {
	const list = [
		{ id: 'a', name: 'Größe' },
		{ id: 'b', name: 'Имя' },
	];
	const find = (text: string) => findByIdOrName(list, text, ({ name }) => name)?.id;
	expect(['GRÖSSE', 'größe', 'Grüße', 'имя', 'Дата'].map(find)).toEqual([
		undefined,
		'a',
		undefined,
		'b',
		undefined,
	]);
});
