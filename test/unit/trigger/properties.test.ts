import type { INode, INodeParameters } from 'n8n-workflow';
import { NodeHelpers } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { SupatableTrigger } from '../../../nodes/SupatableTrigger/SupatableTrigger.node';

const { description } = new SupatableTrigger();
const node: INode = {
	id: 'trigger-1',
	name: 'Supatable Trigger',
	type: 'n8n-nodes-supatable.supatableTrigger',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

const read = (parameters: INodeParameters) =>
	NodeHelpers.getNodeParameters(
		description.properties,
		parameters,
		true,
		false,
		node,
		description,
	);

describe('Supatable Trigger row event filter options', () => {
	const base: INodeParameters = {
		triggerOn: 'rowEvents',
		tableId: { __rl: true, mode: 'id', value: 'cfg_1' },
		options: {
			fieldIds: ['f_stage'],
			statuses: ['active'],
		},
	};

	it('drops fieldIds and statuses when rowEvents is only row.created', () => {
		const resolved = read({ ...base, rowEvents: ['row.created'] });
		expect(resolved?.options).toEqual({});
	});

	it('keeps each filter only when its event is chosen', () => {
		expect(read({ ...base, rowEvents: ['row.updated'] })?.options).toEqual({
			fieldIds: ['f_stage'],
		});
		expect(read({ ...base, rowEvents: ['row.status_changed'] })?.options).toEqual({
			statuses: ['active'],
		});
		expect(read({ ...base, rowEvents: ['row.updated', 'row.status_changed'] })?.options).toEqual({
			fieldIds: ['f_stage'],
			statuses: ['active'],
		});
	});
});
