import type { INodeParameters, INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { NodeHelpers } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { RowStatusValues } from '../../../nodes/Supatable/generated/contract';
import { Supatable } from '../../../nodes/Supatable/Supatable.node';
import { SupatablePollingTrigger } from '../../../nodes/SupatablePollingTrigger/SupatablePollingTrigger.node';
import { SupatableTrigger } from '../../../nodes/SupatableTrigger/SupatableTrigger.node';
import { readPackageFile } from '../../helpers/source.mts';

const { description, methods } = new SupatablePollingTrigger();
const { properties } = description;
const instant = new SupatableTrigger().description.displayName;

const property = (name: string) => properties.find((item) => item.name === name);
const inner = (property('options')?.options ?? []) as INodeProperties[];
const shownNames = (parameters: INodeParameters) =>
	properties
		.filter((item) => NodeHelpers.displayParameter(parameters, item, null, description))
		.map(({ name }) => name);

/** Every value of a key, however deep it is. */
function valuesOf(value: unknown, key: string): unknown[] {
	if (typeof value !== 'object' || value === null) return [];
	return Object.entries(value).flatMap(([name, item]) =>
		name === key ? [item] : valuesOf(item, key),
	);
}

describe('the description', () => {
	it('is that of a polling trigger and fits its codex file', () => {
		expect(description.polling).toBe(true);
		expect(description.group).toEqual(['trigger']);
		expect(description.inputs).toEqual([]);
		expect(description.webhooks).toBeUndefined();
		const codex = JSON.parse(
			readPackageFile('nodes/SupatablePollingTrigger/SupatablePollingTrigger.node.json'),
		) as { node: string; nodeVersion: string };
		expect(codex.node).toBe(`n8n-nodes-supatable.${description.name}`);
		expect(codex.nodeVersion).toBe(`${String(description.version)}.0`);
	});

	it('names the instant trigger as the better choice, in the list of nodes and in the node', () => {
		expect(description.description).toContain(instant);
		expect(properties[0]).toMatchObject({ type: 'notice' });
		expect(properties[0]?.displayName).toContain(`Use <b>${instant}</b> when you can`);
	});

	it('starts with new rows that are active or wait for review', () => {
		const complete = NodeHelpers.getNodeParameters(properties, {}, true, false, null, description);
		expect(complete).toMatchObject({
			watch: 'created',
			filterBy: 'none',
			statuses: ['active', 'staging'],
			options: {},
		});
		const statuses = property('statuses')?.options as INodePropertyOptions[];
		expect(statuses.map(({ value }) => value).sort()).toEqual([...RowStatusValues].sort());
	});

	it('warns of a loop only when updates count', () => {
		expect(shownNames({ watch: 'updated' })).toContain('loopNotice');
		expect(shownNames({ watch: 'created' })).not.toContain('loopNotice');
	});

	it('has a view, rules and the options, and says that a view gives no order and Statuses replaces its statuses', () => {
		expect(shownNames({ filterBy: 'view' })).toContain('viewId');
		expect(shownNames({ filterBy: 'rules' })).toContain('filterRules');
		expect(inner.map(({ name }) => name)).toEqual(['branchId', 'fieldKey', 'fields', 'limit']);
		const view = (property('filterBy')?.options as INodePropertyOptions[]).find(
			({ value }) => value === 'view',
		);
		expect(view?.description).toContain(
			'The order of the view is not used, and Statuses below replaces its statuses.',
		);
	});

	it('uses only lists that exist', () => {
		const loaded = valuesOf(properties, 'loadOptionsMethod') as string[];
		const searched = valuesOf(properties, 'searchListMethod') as string[];
		expect(loaded).toEqual(expect.arrayContaining(['getBranches', 'getFields']));
		expect(searched).toEqual(['searchTables', 'searchViews']);
		expect(Object.keys(methods.loadOptions)).toEqual(expect.arrayContaining(loaded));
		expect(Object.keys(methods.listSearch)).toEqual(expect.arrayContaining(searched));
	});

	it('keeps pollTimes to one per instance when n8n unshifts it on every load', () => {
		const pollTimes: INodeProperties = {
			displayName: 'Poll Times',
			name: 'pollTimes',
			type: 'fixedCollection',
			default: {},
		};
		const first = new SupatablePollingTrigger();
		const second = new SupatablePollingTrigger();
		first.description.properties.unshift(pollTimes);
		second.description.properties.unshift(pollTimes);
		const countOf = (node: SupatablePollingTrigger) =>
			node.description.properties.filter(({ name }) => name === 'pollTimes').length;
		expect(countOf(first)).toBe(1);
		expect(countOf(second)).toBe(1);
		expect(countOf(new SupatablePollingTrigger())).toBe(0);
	});

	it('gives each instance of every node class its own properties array', () => {
		for (const NodeClass of [Supatable, SupatableTrigger, SupatablePollingTrigger]) {
			const one = new NodeClass();
			const two = new NodeClass();
			expect(one.description.properties).not.toBe(two.description.properties);
		}
	});
});
