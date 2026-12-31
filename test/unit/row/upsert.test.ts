import type { IDataObject, INodeParameters } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ROW_ID } from '../../../nodes/Supatable/helpers/mapping';
import type { StubServer } from '../../helpers/index.mts';
import { failureOf, startStub } from '../../helpers/index.mts';
import { column, mapper } from '../mapping/support';
import { byId, runRow } from './node.mts';

let stub: StubServer;

beforeEach(async () => {
	stub = await startStub();
});
afterEach(async () => await stub.close());

const schema = [
	column(ROW_ID, { displayName: 'Row ID', canBeUsedToMatch: true }),
	column('f_company', { displayName: 'Company', fieldType: 'text', canBeUsedToMatch: true }),
	column('f_website', { displayName: 'Website', fieldType: 'url', canBeUsedToMatch: true }),
];

const params = (
	value: IDataObject,
	matchingColumns: string[],
	options: IDataObject = {},
): INodeParameters =>
	({
		tableId: byId('cfg_1'),
		...mapper(value, schema, matchingColumns),
		options,
	}) as unknown as INodeParameters;

describe('Row: Create or Update option Row ID If Known', () => {
	it('refuses a value when matching on Row ID before sending anything', async () => {
		const error = await failureOf(
			runRow(
				'upsert',
				params({ f_company: 'Northwind' }, [ROW_ID], { rowId: 'itm_1' }),
				stub.connection(),
			),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Row ID If Known can only be used when matching on fields');
		expect((error as NodeOperationError).description).toContain('Remove Row ID If Known');
		expect((error as NodeOperationError).description).toContain('choose fields');
		expect(stub.requests).toEqual([]);
	});

	it('allows an added but empty Row ID If Known when matching on Row ID', async () => {
		stub.reply({
			status: 201,
			body: {
				data: [
					{
						index: 0,
						row_id: 'itm_new',
						operation: 'created',
						status: 'active',
						version: 1,
						row: null,
						converted_field_ids: [],
					},
				],
			},
		});
		const [item] = await runRow(
			'upsert',
			params({ id: '', f_company: 'Northwind' }, [ROW_ID], { rowId: '   ' }),
			stub.connection(),
		);
		expect(item?.json).toMatchObject({ id: 'itm_new', operation: 'created' });
		expect(stub.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
			'POST /tables/cfg_1/rows?field_key=name',
		]);
	});

	it('sends Row ID If Known when matching on fields', async () => {
		stub.reply({
			status: 200,
			body: {
				data: [
					{
						index: 0,
						row_id: 'itm_1',
						operation: 'updated',
						status: 'active',
						version: 2,
						row: null,
						converted_field_ids: [],
					},
				],
			},
		});
		const [item] = await runRow(
			'upsert',
			params({ f_company: 'Northwind' }, ['f_website'], { rowId: 'itm_1' }),
			stub.connection(),
		);
		expect(item?.json).toMatchObject({ id: 'itm_1', operation: 'updated' });
		expect(JSON.parse(stub.requests[0]?.body ?? '')).toEqual({
			match_on: ['f_website'],
			rows: [{ id: 'itm_1', fields: { f_company: 'Northwind' } }],
		});
	});
});

describe('Row: Create or Update with no field values', () => {
	it('refuses an item with no values when matching on fields before sending anything', async () => {
		const error = await failureOf(
			runRow(
				'upsert',
				[
					params({ f_website: 'https://northwind.example' }, ['f_website']),
					params({}, ['f_website']),
				],
				stub.connection(),
			),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error).toMatchObject({
			message: 'There is nothing to change',
			description: 'Give at least one field a value besides those that find the row.',
			context: { itemIndex: 1 },
		});
		expect(stub.requests).toEqual([]);
	});

	it('still allows creating a new row without values when matching on an empty Row ID', async () => {
		stub.reply({
			status: 201,
			body: {
				data: [
					{
						index: 0,
						row_id: 'itm_new',
						operation: 'created',
						status: 'active',
						version: 1,
						row: null,
						converted_field_ids: [],
					},
				],
			},
		});
		const [item] = await runRow('upsert', params({ id: '' }, [ROW_ID]), stub.connection());
		expect(item?.json).toMatchObject({ id: 'itm_new', operation: 'created' });
		expect(stub.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
			'POST /tables/cfg_1/rows?field_key=name',
		]);
		expect(JSON.parse(stub.requests[0]?.body ?? '')).toEqual({ rows: [{ fields: {} }] });
	});
});
