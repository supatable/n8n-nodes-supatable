import type { INodeParameters } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { targetOptions } from '../../../nodes/Supatable/actions/run/inputs';
import {
	CHUNK_SUFFIX,
	chunkKey,
	MAX_REQUEST_KEY,
	readRequestKey,
} from '../../../nodes/Supatable/helpers/requestKeys';
import {
	idsIn,
	readMaxEstimate,
	readTarget,
	readText,
} from '../../../nodes/Supatable/actions/run/requests';
import { executeContext } from '../../helpers/index.mts';

const contextOf = (parameters: INodeParameters) => executeContext({ parameters }).context;

const target = (more: object, hasCount = false) =>
	readTarget(
		contextOf({ tableId: 'cfg_1234', enrichmentId: 'flow_1', rowIds: 'itm_1', ...more }),
		0,
		hasCount,
	);

describe('lists of IDs', () => {
	it.each([
		['itm_1', ['itm_1']],
		[' itm_1, itm_2 ,, itm_1 ', ['itm_1', 'itm_2']],
		[
			['itm_1', ' itm_2 ', '', null],
			['itm_1', 'itm_2'],
		],
		['["itm_1", "itm_2"]', ['itm_1', 'itm_2']],
		['', []],
		[null, []],
		[undefined, []],
	])('%j', (given, expected) => {
		expect(idsIn(given)).toEqual(expected);
	});
});

describe('what an item asks for', () => {
	it('leaves out the write mode of the enrichment', () => {
		expect(target({ writeMode: 'saved' })).toEqual({
			path: '/tables/cfg_1234/runs',
			qs: { branch_id: undefined },
			body: { enrichment_id: 'flow_1' },
			rowIds: ['itm_1'],
		});
		expect(target({ writeMode: 'fill_empty' }).body).toHaveProperty('write_mode', 'fill_empty');
	});

	it('sends the enrichment alone when it finds its rows itself', () => {
		const left = { rowsBy: 'none', fieldIds: ['f_a'], writeMode: 'overwrite', rowCount: 5 };
		const body = { enrichment_id: 'flow_1' };
		const expected = { path: '/tables/cfg_1234/runs', qs: { branch_id: undefined }, body };
		expect(target(left)).toEqual(expected);
		expect(target(left, true)).toEqual(expected);
		expect(() => target({ rowsBy: 'none', enrichmentId: '', fieldIds: ['f_a'] })).toThrow(
			'No enrichment is chosen',
		);
	});

	it('gives the same fields in another order the same body', () => {
		const one = target({ fieldIds: ['f_b', 'f_a'] });
		expect(one).toEqual(target({ fieldIds: 'f_a, f_b' }));
	});

	it.each([
		[{ enrichmentId: '' }, 'No enrichment is chosen'],
		[{ rowIds: '' }, 'No row is chosen'],
		[{ rowIds: [] }, 'No row is chosen'],
		[{ rowsBy: 'selection' }, 'No view is chosen'],
		[{ rowsBy: 'selection', filterBy: 'none' }, 'No filter is chosen'],
		[{ rowsBy: 'selection', filterBy: '' }, 'No filter is chosen'],
		[{ rowsBy: 'selection', filterBy: 'other' }, 'No filter is chosen'],
		[
			{ rowsBy: 'selection', filterBy: 'view', viewId: 'v_1', narrowBy: '' },
			'Narrow the View By is not valid',
		],
		[
			{ rowsBy: 'selection', filterBy: 'view', viewId: 'v_1', narrowBy: 'other' },
			'Narrow the View By is not valid',
		],
		[{ rowsBy: 'selection', filterBy: 'rules' }, 'The filter has no rules'],
		[{ rowsBy: 'selection', options: { search: '' } }, 'Search is empty'],
		[{ rowsBy: 'selection', options: { search: ' ' } }, 'Search is empty'],
		[{ rowsBy: 'selection', options: { search: null } }, 'Search is empty'],
		[{ rowsBy: 'selection', options: { search: undefined } }, 'Search is empty'],
		[{ options: { branchId: '' } }, 'Branch is empty'],
		[{ rowsBy: 'count', rowCount: 5 }, 'Rows By is not valid'],
	])('refuses %j', (more, message) => {
		expect(() => target({ viewId: '', filterBy: 'view', ...more })).toThrow(message);
	});

	it('names View or Filter and No Rows in the hint when Row IDs is empty', () => {
		for (const rowIds of ['', []]) {
			let caught: unknown;
			try {
				target({ rowIds });
			} catch (error) {
				caught = error;
			}
			expect(caught).toBeInstanceOf(NodeOperationError);
			expect((caught as NodeOperationError).message).toBe('No row is chosen');
			expect((caught as NodeOperationError).description).toContain('"View or Filter"');
			expect((caught as NodeOperationError).description).toContain('"No Rows"');
			expect((caught as NodeOperationError).description).toContain('adds new rows');
		}
	});

	it('takes Number of Rows where count is offered (Run: Estimate) and checks the number', () => {
		expect(target({ rowsBy: 'count', rowCount: 5 }, true)).toEqual({
			path: '/tables/cfg_1234/runs',
			qs: { branch_id: undefined },
			body: { enrichment_id: 'flow_1', row_count: 5 },
			rowIds: undefined,
		});
		for (const rowCount of [0, 'many']) {
			expect(() => target({ rowsBy: 'count', rowCount }, true)).toThrow(
				'Number of Rows must be a whole number of 1 or more',
			);
		}
	});

	it('offers only active rows in the run statuses picker', () => {
		const statuses = targetOptions.find((option) => option.name === 'statuses');
		expect(statuses?.options).toEqual([{ name: 'Active', value: 'active' }]);
		expect(statuses?.description).toContain('Only active rows can run');
	});

	it('normalizes a scalar statuses expression to a list', () => {
		const found = target({
			rowsBy: 'selection',
			filterBy: 'view',
			viewId: 'v_1',
			options: { statuses: 'staging' },
		});
		expect(found.body.selection).toEqual({ view_id: 'v_1', statuses: ['staging'] });
	});
});

describe('own request keys', () => {
	const read = (options: object) => readRequestKey(contextOf({ options } as INodeParameters), 0);

	it('returns undefined when not added and trims a valid key', () => {
		expect(read({})).toBeUndefined();
		expect(read({ requestKey: ' order-1 ' })).toBe('order-1');
	});

	it.each(['', ' ', null, undefined])('refuses a blank added key: %j', (requestKey) => {
		expect(() => read({ requestKey })).toThrow('Request Key is empty');
	});

	it('refuses a key longer than 255 characters or ending in the chunk suffix', () => {
		expect(() => read({ requestKey: 'a'.repeat(MAX_REQUEST_KEY + 1) })).toThrow(
			'Request Key is longer than 255 characters',
		);
		expect(() => read({ requestKey: `order-1${CHUNK_SUFFIX}2` })).toThrow(
			'Request Key uses a reserved ending',
		);
	});

	it('adds the reserved suffix to further chunks and checks the 255-character limit', () => {
		const ctx = contextOf({});
		expect(chunkKey(ctx, 0, 'order-1', 0)).toBe('order-1');
		expect(chunkKey(ctx, 0, 'order-1', 1)).toBe(`order-1${CHUNK_SUFFIX}2`);
		const nearLimit = 'a'.repeat(MAX_REQUEST_KEY - 5);
		expect(chunkKey(ctx, 0, nearLimit, 0)).toBe(nearLimit);
		expect(() => chunkKey(ctx, 0, nearLimit, 1)).toThrow(
			'Request Key is too long to split into several runs',
		);
	});
});

describe('the highest cost', () => {
	const read = (maxEstimate: object) =>
		readMaxEstimate(contextOf({ maxEstimate } as INodeParameters), 0);

	it('sends only what was added, and 0 as well', () => {
		expect(read({})).toEqual({});
		expect(read({ dataCredits: 0, aiCredits: '12.5' })).toEqual({
			max_estimate: { data_credits: 0, ai_credits: 12.5 },
		});
	});

	it.each([null, undefined, '', 'many', -1])('is never lost: %j', (operations) => {
		expect(() => read({ operations })).toThrow('The highest cost in Operations is not a number');
	});
});

it('an empty text is no option', () => {
	const options = { requestKey: ' ', mappingRevision: ' mr_1 ' };
	const context = contextOf({ options });
	expect(readText(context, 0, 'options.requestKey')).toBeUndefined();
	expect(readText(context, 0, 'options.mappingRevision')).toBe('mr_1');
});
