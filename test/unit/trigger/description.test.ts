import type { INodeParameters, INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { NodeHelpers } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import {
	RowStatusValues,
	WebhookSubscriptionValues,
} from '../../../nodes/Supatable/generated/contract';
import { SupatableTrigger } from '../../../nodes/SupatableTrigger/SupatableTrigger.node';
import { readPackageFile } from '../../helpers/source.mts';

const { description, methods } = new SupatableTrigger();
const { properties } = description;

const shownFor = (parameters: INodeParameters) =>
	properties.filter((item) => NodeHelpers.displayParameter(parameters, item, null, description));
const complete = (parameters: INodeParameters) =>
	NodeHelpers.getNodeParameters(properties, parameters, true, false, null, description) ?? {};
const optionsOf = (name: string) =>
	shownFor({ triggerOn: name === 'runEvents' ? 'runEvents' : 'rowEvents' }).find(
		(item) => item.name === name,
	)?.options as INodePropertyOptions[];
const inner = (triggerOn: string) =>
	(shownFor({ triggerOn }).find(({ name }) => name === 'options')?.options ??
		[]) as INodeProperties[];

describe('the description', () => {
	it('is that of a webhook trigger and fits its codex file', () => {
		expect(description.group).toEqual(['trigger']);
		expect(description.inputs).toEqual([]);
		expect(description.usableAsTool).toBeUndefined();
		expect(description.webhooks).toEqual([
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		]);
		const codex = JSON.parse(
			readPackageFile('nodes/SupatableTrigger/SupatableTrigger.node.json'),
		) as { node: string; nodeVersion: string };
		expect(codex.node).toBe(`n8n-nodes-supatable.${description.name}`);
		expect(codex.nodeVersion).toBe(`${String(description.version)}.0`);
	});

	it('offers every event and status of the contract', () => {
		const values = [...optionsOf('rowEvents'), ...optionsOf('runEvents')].map(({ value }) => value);
		expect(values.sort()).toEqual([...WebhookSubscriptionValues].sort());
		const statuses = inner('rowEvents').find(({ name }) => name === 'statuses');
		const offered = (statuses?.options as INodePropertyOptions[]).map(({ value }) => value);
		expect(offered.sort()).toEqual([...RowStatusValues].sort());
	});

	it.each(['rowEvents', 'runEvents'])('shows every name once for %s', (triggerOn) => {
		const names = shownFor({ triggerOn }).map(({ name }) => name);
		expect(new Set(names).size).toBe(names.length);
		expect(names).toContain('tableId');
	});

	it('has the options of the two kinds', () => {
		const names = (triggerOn: string) => inner(triggerOn).map(({ name }) => name);
		expect(names('rowEvents')).toEqual([
			'branchId',
			'fieldKey',
			'ignoreRuns',
			'fieldIds',
			'statuses',
		]);
		expect(names('runEvents')).toEqual(['branchId']);
	});

	it('uses only lists that exist', () => {
		const all = [...properties, ...inner('rowEvents'), ...inner('runEvents')];
		const loaded = all.flatMap(({ typeOptions }) => typeOptions?.loadOptionsMethod ?? []);
		const searched = all.flatMap(({ modes = [] }) =>
			modes.flatMap(({ typeOptions }) => typeOptions?.searchListMethod ?? []),
		);
		expect(new Set(loaded)).toEqual(new Set(['getBranches', 'getEnrichments', 'getFields']));
		expect(Object.keys(methods.loadOptions)).toEqual(expect.arrayContaining(loaded));
		expect(Object.keys(methods.listSearch)).toEqual(expect.arrayContaining(searched));
	});
});

describe('the parameters', () => {
	it('of the other kind do not stay', () => {
		const both = { rowEvents: ['row.created'], runEvents: ['run.failed'], enrichmentIds: ['f_1'] };
		expect(complete({ triggerOn: 'rowEvents', ...both })).not.toHaveProperty('runEvents');
		expect(complete({ triggerOn: 'rowEvents', ...both })).not.toHaveProperty('enrichmentIds');
		expect(complete({ triggerOn: 'runEvents', ...both })).not.toHaveProperty('rowEvents');
	});

	it('have Field Keys only with row values', () => {
		const optionsWith = (includeRowValues: boolean) =>
			complete({ triggerOn: 'rowEvents', includeRowValues, options: { fieldKey: 'id' } }).options;
		expect(optionsWith(true)).toEqual({ fieldKey: 'id' });
		expect(optionsWith(false)).toEqual({});
	});
});
