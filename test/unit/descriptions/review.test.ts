import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Supatable } from '../../../nodes/Supatable/Supatable.node';
import { TOOL_MAX_LIMIT } from '../../../nodes/Supatable/descriptions/common';
import { fieldType } from '../../../nodes/Supatable/descriptions/fieldSettings';
import { limitOf } from '../../../nodes/Supatable/descriptions/read';
import { bindClock, resetClock, sleep } from '../../helpers/clock.mts';
import {
	executeContext,
	failureOf,
	pauses,
	problemReply,
	startStub,
	type StubServer,
} from '../../helpers/index.mts';

const node = new Supatable();
const properties = node.description.properties;

const forOp = (resource: string, operation: string) =>
	properties.filter(
		(prop) =>
			prop.displayOptions?.show?.resource?.includes(resource) &&
			prop.displayOptions?.show?.operation?.includes(operation),
	);

const opChoice = (resource: string, value: string): INodePropertyOptions | undefined => {
	const op = properties.find(
		(prop) =>
			prop.name === 'operation' && prop.displayOptions?.show?.resource?.includes(resource),
	);
	return (op?.options as INodePropertyOptions[] | undefined)?.find((item) => item.value === value);
};

const collectionOption = (props: INodeProperties[], collection: string, name: string) => {
	const group = props.find((prop) => prop.name === collection);
	return (group?.options as INodeProperties[] | undefined)?.find((item) => item.name === name);
};

let stub: StubServer | undefined;
afterEach(async () => {
	await stub?.close();
	stub = undefined;
});

describe('descriptions, annotations and agent guardrails', () => {
	it('F1.6 and F2.3: documents YYYY-MM-DD date rules and total link count location', () => {
		const rowCount = forOp('row', 'count');
		const rules = rowCount.find((prop) => prop.name === 'filterRules');
		const ruleValues = (rules?.options?.[0] as { values?: INodeProperties[] } | undefined)?.values;
		const valueProp = ruleValues?.find((prop) => prop.name === 'value');
		expect(valueProp?.description).toContain('YYYY-MM-DD');
		expect(valueProp?.description).toContain('$today.toISODate()');
		expect(opChoice('row', 'getLinks')?.description).toContain('Row: Get');
		expect(opChoice('row', 'getLinks')?.description).toContain('Include Linked Row IDs');
	});

	it('F2.6, F3.5 and F3.6: labels, field ID warnings and view search 198-char limit', () => {
		const typeNames = (fieldType.options as INodePropertyOptions[]).map(({ name }) => name);
		expect(typeNames).toContain('Yes or No');
		expect(typeNames).toContain('Multi-Select');
		expect(typeNames).not.toContain('Boolean');
		expect(typeNames).not.toContain('Multi Select');
		expect(typeNames).toEqual([...typeNames].sort((a, b) => a.localeCompare(b)));

		for (const op of ['create', 'update']) {
			const group = op === 'create' ? 'additionalFields' : 'updateFields';
			const fieldIds = collectionOption(forOp('view', op), group, 'fieldIds');
			const search = collectionOption(forOp('view', op), group, 'search');
			expect(fieldIds?.description).toContain('Field names are not accepted');
			expect(search?.description).toContain('198');
		}
		for (const [resource, op] of [
			['field', 'update'],
			['field', 'delete'],
			['row', 'getLinks'],
			['row', 'changeLinks'],
		]) {
			const fieldId = forOp(resource, op).find((prop) => prop.name === 'fieldId');
			expect(fieldId?.description).toContain('Field names are not accepted');
		}
	});

	it('F5.1 and F5.2: disables expressions on confirmed, marks View: Delete permanent and Run: Resume destructive', () => {
		for (const resource of ['field', 'table', 'workbook']) {
			const confirmed = forOp(resource, 'delete').find((prop) => prop.name === 'confirmed');
			expect(confirmed?.noDataExpression).toBe(true);
			expect(confirmed?.description).toContain('no expression');
		}
		expect(opChoice('view', 'delete')?.description).toContain('cannot be restored');
		const resume = opChoice('run', 'resume') as
			| { annotations?: { destructive?: boolean } }
			| undefined;
		expect(resume?.annotations?.destructive).toBe(true);
		expect(opChoice('run', 'start')?.description).toContain('Run: Estimate');
		expect(opChoice('run', 'start')?.description).toContain('Highest Cost');
		expect(opChoice('run', 'start')?.description).toContain('Request Key');
		expect(opChoice('run', 'retry')?.description).toContain('Highest Cost');
		expect(opChoice('run', 'retry')?.description).toContain('Request Key');
	});

	it('F5.3: hides Return All and bounds Limit for AI agent tools', () => {
		const paginated: [string, string][] = [
			['row', 'getAll'],
			['row', 'getAllDeleted'],
			['row', 'getLinks'],
			['import', 'getResults'],
			['table', 'getAll'],
			['workbook', 'getAll'],
			['enrichment', 'getAll'],
			['run', 'getAll'],
		];
		for (const [resource, operation] of paginated) {
			const props = forOp(resource, operation);
			const returnAll = props.find((prop) => prop.name === 'returnAll');
			expect(returnAll?.displayOptions?.hide).toEqual({ '@tool': [true] });
			const toolLimit = props.find(
				(prop) => prop.name === 'limit' && prop.displayOptions?.show?.['@tool']?.includes(true),
			);
			expect(toolLimit?.typeOptions?.maxValue).toBe(TOOL_MAX_LIMIT);
		}
		const toolDesc = { ...node.description, name: `${node.description.name}Tool` };
		const bounded = executeContext({
			description: toolDesc,
			parameters: { resource: 'row', operation: 'getAll', returnAll: true, limit: 25 },
		}).context;
		expect(limitOf(bounded, 0)).toBe(25);
		const tooHigh = executeContext({
			description: toolDesc,
			parameters: { resource: 'row', operation: 'getAll', limit: TOOL_MAX_LIMIT + 1 },
		}).context;
		expect(() => limitOf(tooHigh, 0)).toThrow(`Limit cannot be higher than ${TOOL_MAX_LIMIT}`);
	});

	it('F5.4: documents filterJson schema, pattern subset and ID discovery operations', () => {
		const filterJson = forOp('row', 'getAll').find((prop) => prop.name === 'filterJson');
		expect(filterJson?.description).toContain('"all" or "any"');
		expect(filterJson?.description).toContain('value2');
		expect(filterJson?.description).toContain('not_empty');

		const pattern = collectionOption(forOp('field', 'create'), 'additionalFields', 'pattern');
		expect(pattern?.description).toContain('^');
		expect(pattern?.description).toContain('$');
		expect(pattern?.description).toContain('quantifier');

		const tableId = forOp('row', 'get').find((prop) => prop.name === 'tableId');
		expect(tableId?.description).toContain('Table: Get Many');
		const enrichmentId = forOp('run', 'start').find((prop) => prop.name === 'enrichmentId');
		expect(enrichmentId?.description).toContain('Enrichment: Get Many');
	});

	it('F2.9: skips the second DELETE only when dry_run reports deleted: true', async () => {
		const server = await startStub();
		stub = server;
		const tableDelete = () =>
			executeContext({
				...server.connection(),
				description: node.description,
				parameters: {
					resource: 'table',
					operation: 'delete',
					tableId: { __rl: true, mode: 'id', value: 'cfg_1' },
					confirmed: true,
				},
			}).context;

		server.reply({
			status: 200,
			body: { deleted: true, impact: { rows: 0 }, impact_token: null },
		});
		const [[already]] = await node.execute.call(tableDelete());
		expect(already?.json).toEqual({
			id: 'cfg_1',
			deleted: true,
			impact: { rows: 0 },
			impact_token: null,
		});
		expect(server.requests.map(({ path }) => path)).toEqual(['/tables/cfg_1?dry_run=true']);

		server.requests.length = 0;
		server.reply(
			{ status: 200, body: { deleted: false, impact: { rows: 0 }, impact_token: null } },
			{ status: 200, body: { deleted: true, impact: { rows: 0 }, impact_token: null } },
		);
		const [[deleted]] = await node.execute.call(tableDelete());
		expect(deleted?.json).toEqual({
			id: 'cfg_1',
			deleted: true,
			impact: { rows: 0 },
			impact_token: null,
		});
		expect(server.requests.map(({ path }) => path)).toEqual([
			'/tables/cfg_1?dry_run=true',
			'/tables/cfg_1',
		]);

		server.requests.length = 0;
		server.reply(
			{ status: 200, body: { deleted: false, impact: { rows: 0 }, impact_token: null } },
			problemReply('impact_not_confirmed'),
		);
		const error = await failureOf(node.execute.call(tableDelete()));
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			httpCode: '422',
			description: expect.stringContaining('Code: impact_not_confirmed.'),
		});
		expect(server.requests.map(({ path }) => path)).toEqual([
			'/tables/cfg_1?dry_run=true',
			'/tables/cfg_1',
		]);
	});

	it('F6.1 and F6.2: ignores stale sleep after resetClock and freezes Date.now between sleeps', async () => {
		let advanced = 0;
		bindClock(async (ms) => {
			advanced += ms;
		});
		const pending = sleep(5_000);
		resetClock();
		let nextAdvanced = 0;
		bindClock(async (ms) => {
			nextAdvanced += ms;
		});
		await pending;
		expect(advanced).toBe(0);
		expect(nextAdvanced).toBe(0);
		expect(pauses()).toEqual([]);

		expect(vi.isFakeTimers()).toBe(true);
		const before = Date.now();
		await sleep(0);
		expect(Date.now()).toBe(before);
		await sleep(3_000);
		expect(Date.now()).toBe(before + 3_000);
	});
});
