import type { INodeParameters } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { readSettings } from '../../../nodes/SupatablePollingTrigger/settings';
import { SupatablePollingTrigger } from '../../../nodes/SupatablePollingTrigger/SupatablePollingTrigger.node';
import { pollContext } from '../../helpers/index.mts';

const { description } = new SupatablePollingTrigger();
const table = { __rl: true as const, mode: 'id' as const, value: 'cfg_1234' };

const settingsOf = (parameters: INodeParameters) =>
	readSettings(pollContext({ description, parameters: { tableId: table, ...parameters } }).context);

describe('what a poll asks for', () => {
	it('has the defaults', () => {
		expect(settingsOf({})).toEqual({
			path: '/tables/cfg_1234/rows/query',
			qs: { field_key: 'name' },
			query: { statuses: ['active', 'staging'] },
			watch: 'created',
			limit: Infinity,
			source: 'cfg_1234  created',
		});
	});

	it('takes the filter, the statuses and the options', () => {
		const rule = { field: 'f_stage', op: 'eq', value: 'Lead' };
		const options = { branchId: 'brn_1', fieldKey: 'id', fields: ['f_stage'], limit: 5 };
		const given = { watch: 'updated', filterBy: 'rules', filterRules: { rule: [rule] } };
		expect(settingsOf({ ...given, statuses: ['rejected'], options })).toEqual({
			path: '/tables/cfg_1234/rows/query',
			qs: { field_key: 'id', branch_id: 'brn_1' },
			query: {
				filter: { mode: 'all', rules: [rule] },
				statuses: ['rejected'],
				fields: ['f_stage'],
			},
			watch: 'updated',
			limit: 5,
			source: 'cfg_1234 brn_1 updated',
		});
	});

	it('takes a view and leaves an empty list of statuses to it', () => {
		const viewId = { ...table, value: '5b0c3f3e-6a0e-4f0b-9f57-0b7f6f1f2a11' };
		expect(settingsOf({ filterBy: 'view', viewId, statuses: [] }).query).toEqual({
			view_id: viewId.value,
		});
	});

	it('takes one text from an expression where a list is expected', () => {
		const given = { statuses: 'archived', options: { fields: 'f_stage' } };
		expect(settingsOf(given).query).toEqual({ statuses: ['archived'], fields: ['f_stage'] });
	});

	it('keeps numeric field names including 0 and drops blanks', () => {
		const given = { options: { fields: [2025, 0, '', '  '] } };
		expect(settingsOf(given).query).toEqual({
			statuses: ['active', 'staging'],
			fields: ['2025', '0'],
		});
	});

	it.each([0, -1, 1.5, '', 'many'])('refuses the limit %j', (limit) => {
		expect(() => settingsOf({ options: { limit } })).toThrow(/whole number of 1 or more/);
	});

	it('refuses a missing table, an empty branch and an empty filter', () => {
		expect(() => settingsOf({ tableId: { ...table, value: '' } })).toThrow('No table is chosen');
		expect(() => settingsOf({ options: { branchId: '' } })).toThrow('Branch is empty');
		expect(() => settingsOf({ filterBy: 'rules' })).toThrow('The filter has no rules');
	});

	it('refuses unknown Watch, Field Keys and Locator Mode values with allowed choices', () => {
		expect(() => settingsOf({ watch: 'modified' })).toThrow('Watch is not valid');
		expect(() => settingsOf({ options: { fieldKey: 'label' } })).toThrow('Field Keys is not valid');
		expect(() => settingsOf({ tableId: { __rl: true, mode: 'name', value: 'Companies' } })).toThrow(
			'Locator Mode is not valid',
		);
	});
});
