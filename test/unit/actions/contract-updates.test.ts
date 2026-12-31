import type { IDataObject, INodeProperties, ResourceMapperValue } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Supatable } from '../../../nodes/Supatable/Supatable.node';
import { description as fieldDeleteDescription } from '../../../nodes/Supatable/actions/field/delete.operation';
import { description as importResultsDescription } from '../../../nodes/Supatable/actions/import/getResults.operation';
import { description as changeLinksDescription } from '../../../nodes/Supatable/actions/row/changeLinks.operation';
import { description as tableDeleteDescription } from '../../../nodes/Supatable/actions/table/delete.operation';
import { description as viewCreateDescription } from '../../../nodes/Supatable/actions/view/create.operation';
import { description as viewUpdateDescription } from '../../../nodes/Supatable/actions/view/update.operation';
import { description as workbookDeleteDescription } from '../../../nodes/Supatable/actions/workbook/delete.operation';
import type {
	Field,
	FieldDeleteImpact,
	FieldDeleteResult,
	LinksChangeResult,
	Run,
	Webhook,
} from '../../../nodes/Supatable/generated/contract';
import { apiError, problemOf } from '../../../nodes/Supatable/helpers/errors';
import { sortProperty } from '../../../nodes/Supatable/helpers/filter';
import { resourceMapping } from '../../../nodes/Supatable/methods/resourceMapping';
import { idempotencyKey } from '../../../nodes/Supatable/transport';
import { SupatableTrigger } from '../../../nodes/SupatableTrigger/SupatableTrigger.node';
import {
	executeContext,
	failureOf,
	hookContext,
	loadOptionsContext,
	problem,
	problemReply,
	startStub,
	type StubServer,
} from '../../helpers/index.mts';

const node = new Supatable();
const trigger = new SupatableTrigger();
const byId = (value: string) => ({ __rl: true as const, mode: 'id' as const, value });

const propertyOf = (
	properties: readonly INodeProperties[],
	name: string,
): INodeProperties | undefined => properties.find((property) => property.name === name);

const nestedOption = (
	properties: readonly INodeProperties[],
	collection: string,
	optionName: string,
): INodeProperties | undefined => {
	const group = propertyOf(properties, collection);
	const options = (group?.options ?? []) as INodeProperties[];
	return options.find((option) => option.name === optionName);
};

let stub: StubServer;

beforeEach(async () => {
	stub = await startStub();
});
afterEach(async () => await stub.close());

describe('changeLinks without rows:read', () => {
	it('preserves null added, removed and total in the output', async () => {
		const reply: LinksChangeResult = {
			row_id: 'itm_1',
			version: 4,
			added: null,
			removed: null,
			total: null,
		};
		stub.reply({ body: reply });
		const { context } = executeContext({
			...stub.connection(),
			description: node.description,
			parameters: {
				resource: 'row',
				operation: 'changeLinks',
				tableId: byId('cfg_1'),
				rowId: 'itm_1',
				fieldId: 'f_contacts',
				changeBy: 'addRemove',
				add: 'itm_2',
			},
		});
		const [items] = await node.execute.call(context);
		expect(items).toHaveLength(1);
		expect(items[0]?.json).toEqual(reply);
		expect(stub.requests).toHaveLength(1);
		expect(stub.requests[0]).toMatchObject({
			method: 'POST',
			path: '/tables/cfg_1/rows/itm_1/links/f_contacts',
		});
	});

	it('documents that added, removed and total are empty without rows:read', () => {
		const changeBy = propertyOf(changeLinksDescription, 'changeBy');
		expect(changeBy?.description).toContain('rows:read');
		expect(changeBy?.description).toContain('added, removed and total');
	});
});

describe('upsertRows conditional rows:read and single key field of any type', () => {
	it('explains the single key field and Row ID alternative on 403 missing_scope for rows:read', async () => {
		stub.reply(
			problemReply('missing_scope', {
				required_scope: 'rows:read',
				detail: 'Matching on several fields needs rows:read.',
			}),
		);
		const { context } = executeContext({
			...stub.connection(),
			description: node.description,
			parameters: {
				resource: 'row',
				operation: 'upsert',
				tableId: byId('cfg_1'),
				columns: {
					mappingMode: 'defineBelow',
					value: { f_company: 'Northwind', f_stage: 'opt_lead' },
					matchingColumns: ['f_company', 'f_stage'],
					schema: [
						{
							id: 'f_company',
							displayName: 'Company',
							required: false,
							defaultMatch: false,
							display: true,
							type: 'string',
							canBeUsedToMatch: true,
						},
						{
							id: 'f_stage',
							displayName: 'Stage',
							required: false,
							defaultMatch: false,
							display: true,
							type: 'options',
							canBeUsedToMatch: true,
						},
					],
				},
			},
		});
		const error = await failureOf(node.execute.call(context));
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '403' });
		expect(problemOf(error)?.code).toBe('missing_scope');
		expect(error.description).toContain('rows:read');
		expect(error.description).toContain(
			'match on a single key field or the Row ID, which needs only rows:write',
		);
		expect(stub.requests).toHaveLength(1);
	});

	it('gives operation-specific hints for field_not_a_key', () => {
		const ctxNode = executeContext().context.getNode();
		const upsertError = apiError(ctxNode, problem('field_not_a_key'), {
			operationId: 'upsertRows',
		});
		const importError = apiError(ctxNode, problem('field_not_a_key'), {
			operationId: 'createImport',
		});
		expect(upsertError.description).toContain('single key field of any type');
		expect(importError.description).toContain('An import can match only on a key field.');
	});

	it('offers a boolean key field for matching and sends false cleanly', async () => {
		const fields: Field[] = [
			{
				id: 'f_primary',
				name: 'Is Primary',
				type: 'boolean',
				description: null,
				required: false,
				writable: true,
				filterable: true,
				filter_ops: ['true', 'false', 'empty', 'not_empty'],
				sortable: true,
				is_key: true,
				choices: [],
				allow_new_choices: false,
				validation: null,
				link: null,
			},
			{
				id: 'f_company',
				name: 'Company',
				type: 'text',
				description: null,
				required: false,
				writable: true,
				filterable: true,
				filter_ops: ['eq'],
				sortable: true,
				is_key: false,
				choices: [],
				allow_new_choices: false,
				validation: null,
				link: null,
			},
		];
		stub.reply({ body: { data: fields, schema_version: 1, branch_id: 'brn_1' } });
		const { context: loadCtx } = loadOptionsContext({
			...stub.connection(),
			description: node.description,
			parameters: { resource: 'row', operation: 'upsert', tableId: byId('cfg_1') },
		});
		const mapped = await resourceMapping.getUpsertColumns.call(loadCtx);
		const primary = mapped.fields.find(({ id }) => id === 'f_primary');
		expect(primary).toMatchObject({
			canBeUsedToMatch: true,
			defaultMatch: true,
			removed: false,
			type: 'boolean',
		});

		stub.reply({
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
		const columns: ResourceMapperValue = {
			mappingMode: 'defineBelow',
			value: { f_primary: false, f_company: 'Northwind' },
			matchingColumns: ['f_primary'],
			schema: mapped.fields,
			attemptToConvertTypes: false,
			convertFieldsToString: false,
		};
		const { context: execCtx } = executeContext({
			...stub.connection(),
			description: node.description,
			parameters: {
				resource: 'row',
				operation: 'upsert',
				tableId: byId('cfg_1'),
				columns,
			},
		});
		const [items] = await node.execute.call(execCtx);
		expect(items[0]?.json).toMatchObject({ id: 'itm_1', operation: 'updated' });
		const sent = JSON.parse(stub.requests[1]?.body ?? '{}') as IDataObject;
		expect(sent).toEqual({
			match_on: ['f_primary'],
			rows: [{ fields: { f_primary: false, f_company: 'Northwind' } }],
		});
	});
});

describe('deleting with webhooks, active runs and workbook impact', () => {
	it('reports webhook usage on Field: Delete field_in_use and documents webhooks', async () => {
		const impact: FieldDeleteImpact = {
			cells_with_value: 0,
			used_by: [{ type: 'webhook', id: 'whe_1', name: 'New leads' }],
			restorable: 'console',
		};
		const dryRun: FieldDeleteResult = { deleted: false, impact, impact_token: 'imp1.field' };
		stub.reply(
			{ body: dryRun },
			problemReply('field_in_use', {
				detail: 'Something uses this field.',
				errors: [
					{
						code: 'field_in_use',
						parameter: 'field_id',
						field_id: 'f_stage',
						detail: 'The webhook "New leads" (whe_1) uses this field.',
					},
				],
			}),
		);
		const { context } = executeContext({
			...stub.connection(),
			description: node.description,
			parameters: {
				resource: 'field',
				operation: 'delete',
				tableId: byId('cfg_1'),
				fieldId: 'f_stage',
				confirmed: true,
			},
		});
		const error = await failureOf(node.execute.call(context));
		expect(problemOf(error)?.code).toBe('field_in_use');
		expect(error.description).toContain('The webhook "New leads" (whe_1) uses this field.');
		expect(error.description).toContain('Nothing was deleted. Remove the field there first.');
		expect(propertyOf(fieldDeleteDescription, 'fieldId')?.description).toContain('webhook');
	});

	it('mentions active runs on Table: Delete impact_changed and confirmation switch', async () => {
		stub.reply(
			{
				body: {
					deleted: false,
					impact: {
						rows: 0,
						branches: 1,
						linked_tables: [],
						enrichments: [],
						webhooks: [],
						active_runs: 0,
						restorable_until: '2027-01-23T09:31:12.418Z',
					},
					impact_token: 'imp1.table',
				},
			},
			problemReply('impact_changed', { detail: 'A run is active now.' }),
		);
		const { context } = executeContext({
			...stub.connection(),
			description: node.description,
			parameters: {
				resource: 'table',
				operation: 'delete',
				tableId: byId('cfg_1'),
				confirmed: true,
			},
		});
		const error = await failureOf(node.execute.call(context));
		expect(problemOf(error)?.code).toBe('impact_changed');
		expect(error.description).toContain('a run is active now when none was');
		expect(propertyOf(tableDeleteDescription, 'confirmed')?.description).toContain(
			'a run became active when none was',
		);
	});

	it('keeps Workbook: Delete impact_changed and description free of table rows and active runs', async () => {
		stub.reply(
			{
				body: {
					deleted: false,
					impact: {
						tables_deleted: [],
						tables_kept: [],
						reports: [],
						restorable_until: '2027-01-23T09:31:12.418Z',
						workbook_restorable: false,
					},
					impact_token: 'imp1.wbk',
				},
			},
			problemReply('impact_changed', { detail: 'A report was added.' }),
		);
		const { context } = executeContext({
			...stub.connection(),
			description: node.description,
			parameters: {
				resource: 'workbook',
				operation: 'delete',
				workbookId: byId('wbk_1'),
				confirmed: true,
			},
		});
		const error = await failureOf(node.execute.call(context));
		expect(problemOf(error)?.code).toBe('impact_changed');
		expect(error.description).toContain('tables or reports of the workbook changed');
		expect(error.description).not.toContain('run is active');
		expect(propertyOf(workbookDeleteDescription, 'confirmed')?.description).toContain(
			'are empty unless Count Rows and Active Runs First is on',
		);
	});
});

describe('webhook create, update and rotate 401 invalid_credential', () => {
	const existingWebhook = (more: Partial<Webhook> = {}): Webhook => ({
		id: 'whe_1',
		url: 'https://hooks.example.com/webhook/supatable',
		url_host: 'hooks.example.com',
		url_fingerprint: '0'.repeat(64),
		description: 'External hook',
		event_types: ['row.created'],
		table_id: 'cfg_1',
		branch_id: 'brn_1',
		field_ids: [],
		statuses: [],
		enrichment_ids: [],
		exclude_sources: [],
		state: 'active',
		disabled_reason: null,
		secret_last_four: 'cret',
		has_delivery_token: false,
		created_at: '2026-12-24T09:30:00.000Z',
		updated_at: '2026-12-24T09:30:00.000Z',
		...more,
	});

	const triggerParams = {
		triggerOn: 'rowEvents',
		tableId: byId('cfg_1'),
		rowEvents: ['row.created'],
	};

	it('fails without retrying or storing state when createWebhook returns 401 invalid_credential', async () => {
		stub.reply(problemReply('invalid_credential', { detail: 'The credential ended.' }));
		const staticData: IDataObject = {};
		const { context } = hookContext({
			...stub.connection(),
			description: trigger.description,
			parameters: triggerParams,
			staticData,
		});
		const error = await failureOf(trigger.webhookMethods.default.create.call(context));
		expect(error).toMatchObject({ httpCode: '401' });
		expect(problemOf(error)?.code).toBe('invalid_credential');
		expect(error.description).toContain('expired');
		expect(staticData).toEqual({});
		expect(stub.requests).toHaveLength(1);
	});

	it('fails cleanly when updateWebhook or rotateWebhookSecret returns 401 invalid_credential', async () => {
		stub.reply(
			{ body: { data: [existingWebhook({ state: 'paused' })], has_more: false, next_cursor: null } },
			problemReply('invalid_credential', { detail: 'The credential ended.' }),
		);
		const pausedData: IDataObject = { webhookId: 'whe_1', secret: 'whsec_oldsecret' };
		const pausedHook = hookContext({
			...stub.connection(),
			description: trigger.description,
			parameters: triggerParams,
			staticData: pausedData,
		});
		const updateError = await failureOf(
			trigger.webhookMethods.default.checkExists.call(pausedHook.context),
		);
		expect(updateError).toMatchObject({ httpCode: '401' });
		expect(problemOf(updateError)?.code).toBe('invalid_credential');
		expect(pausedData).toEqual({ webhookId: 'whe_1', secret: 'whsec_oldsecret' });
		expect(stub.requests.map(({ method }) => method)).toEqual(['GET', 'PATCH']);

		stub.reply(
			{
				body: {
					data: [existingWebhook({ state: 'active', secret_last_four: '9999' })],
					has_more: false,
					next_cursor: null,
				},
			},
			problemReply('invalid_credential', { detail: 'The credential ended.' }),
		);
		const rotateData: IDataObject = { webhookId: 'whe_1', secret: 'whsec_oldsecret' };
		const rotateHook = hookContext({
			...stub.connection(),
			description: trigger.description,
			parameters: triggerParams,
			staticData: rotateData,
		});
		const rotateError = await failureOf(
			trigger.webhookMethods.default.checkExists.call(rotateHook.context),
		);
		expect(rotateError).toMatchObject({ httpCode: '401' });
		expect(problemOf(rotateError)?.code).toBe('invalid_credential');
		expect(rotateData).toEqual({ webhookId: 'whe_1', secret: 'whsec_oldsecret' });
		expect(stub.requests.slice(2).map(({ method }) => method)).toEqual(['GET', 'POST']);
	});
});

describe('imports key space and 404 when table or branch is removed for good', () => {
	it('keeps import idempotency keys distinct from other write operations', () => {
		const { context } = executeContext();
		const payload = { rows: [{ fields: { Company: 'Northwind' } }] };
		expect(idempotencyKey(context, 'import.start', 0, payload)).not.toBe(
			idempotencyKey(context, 'row.create', 0, payload),
		);
	});

	it('explains permanent removal of table or branch on Import: Get Results 404 and help', async () => {
		stub.reply(problemReply('not_found', { detail: 'Import not found.' }));
		const { context } = executeContext({
			...stub.connection(),
			description: node.description,
			parameters: {
				resource: 'import',
				operation: 'getResults',
				importId: 'imp_1',
				outcome: 'failed',
			},
		});
		const error = await failureOf(node.execute.call(context));
		expect(problemOf(error)?.code).toBe('not_found');
		expect(error.description).toContain('table or branch was removed for good');
		expect(propertyOf(importResultsDescription, 'outcome')?.description).toContain(
			'table or branch is removed for good',
		);
	});
});

describe('paused run past pause_expires_at', () => {
	const pausedRun = (overrides: Partial<Run> = {}): Run => ({
		id: 'run_1',
		status: 'paused',
		status_reason: 'quota_exceeded',
		status_message: 'AI credits are used up.',
		trigger: 'enrichment',
		started_by_me: true,
		enrichment_id: 'flow_1',
		enrichment_name: 'Find employee count',
		table_id: 'cfg_1',
		branch_id: 'brn_1',
		field_ids: ['f_employees'],
		rows_total: 10,
		rows_processed: 4,
		error_count: 0,
		created_at: '2026-12-24T09:31:12.418Z',
		started_at: '2026-12-24T09:31:12.418Z',
		completed_at: null,
		progress_at: '2026-12-24T09:34:55.102Z',
		pause_requested_at: null,
		pause_expires_at: '2026-12-25T09:31:12.418Z',
		poll_after_seconds: 15,
		...overrides,
	});

	it('mentions pause_expires_at when Run: Resume receives 409 run_not_resumable', async () => {
		stub.reply(problemReply('run_not_resumable', { detail: 'The pause expired.' }));
		const { context } = executeContext({
			...stub.connection(),
			description: node.description,
			parameters: { resource: 'run', operation: 'resume', runId: 'run_1' },
		});
		const error = await failureOf(node.execute.call(context));
		expect(error).toMatchObject({ httpCode: '409' });
		expect(problemOf(error)?.code).toBe('run_not_resumable');
		expect(error.description).toContain('pause_expires_at');
		expect(stub.requests).toHaveLength(1);
	});

	it('surfaces pause_expires_at in the Run: Get hint even when Simplify is on', async () => {
		stub.reply({ body: pausedRun() });
		const hints: string[] = [];
		const { context } = executeContext({
			...stub.connection(),
			description: node.description,
			parameters: { resource: 'run', operation: 'get', runId: 'run_1', simplify: true },
			hints,
		});
		const [items] = await node.execute.call(context);
		expect(Object.keys(items[0]?.json ?? {}).length).toBeLessThanOrEqual(10);
		expect(hints).toHaveLength(1);
		expect(hints[0]).toBe(
			'Paused: run_1 (quota_exceeded, resumable until 2026-12-25 09:31 UTC). Let it go on with Run: Resume, or end it with Run: Cancel. Operations or credits are used up: status_message says which and when new ones come.',
		);
	});

	it('omits the expiry time when pause_expires_at is null and scopes advice to present reasons', async () => {
		const cases: Array<{ run: Partial<Run>; expected: string }> = [
			{
				run: { status_reason: null, pause_expires_at: null },
				expected: 'Paused: run_1. Let it go on with Run: Resume, or end it with Run: Cancel.',
			},
			{
				run: { status_reason: null, pause_expires_at: '2027-01-08T00:00:00.000Z' },
				expected:
					'Paused: run_1 (resumable until 2027-01-08 00:00 UTC). Let it go on with Run: Resume, or end it with Run: Cancel.',
			},
			{
				run: { status_reason: 'run_timeout', pause_expires_at: '2027-01-08T02:00:00+02:00' },
				expected:
					'Paused: run_1 (run_timeout, resumable until 2027-01-08 00:00 UTC). Let it go on with Run: Resume, or end it with Run: Cancel. The Run timeout was reached: resume at once.',
			},
			{
				run: { status_reason: 'row_limit_reached', pause_expires_at: '2027-01-08T00:00:00.000Z' },
				expected:
					'Paused: run_1 (row_limit_reached, resumable until 2027-01-08 00:00 UTC). Let it go on with Run: Resume, or end it with Run: Cancel. The plan has no room for more rows: delete rows or change the plan before you resume.',
			},
		];
		for (const { run, expected } of cases) {
			stub.reply({ body: pausedRun(run) });
			const hints: string[] = [];
			const { context } = executeContext({
				...stub.connection(),
				description: node.description,
				parameters: { resource: 'run', operation: 'get', runId: 'run_1', simplify: true },
				hints,
			});
			await node.execute.call(context);
			expect(hints).toEqual([expected]);
		}

		stub.reply(
			{
				body: pausedRun({
					id: 'run_1',
					status_reason: 'quota_exceeded',
					pause_expires_at: '2027-01-08T00:00:00.000Z',
				}),
			},
			{
				body: pausedRun({
					id: 'run_2',
					status_reason: 'row_limit_reached',
					pause_expires_at: null,
				}),
			},
		);
		const multiHints: string[] = [];
		const { context } = executeContext({
			...stub.connection(),
			description: node.description,
			items: [{ json: {} }, { json: {} }],
			parameters: [
				{ resource: 'run', operation: 'get', runId: 'run_1', simplify: true },
				{ resource: 'run', operation: 'get', runId: 'run_2', simplify: true },
			],
			hints: multiHints,
		});
		await node.execute.call(context);
		expect(multiHints).toEqual([
			'Paused: run_1 (quota_exceeded, resumable until 2027-01-08 00:00 UTC), run_2 (row_limit_reached). Let them go on with Run: Resume, or end them with Run: Cancel. Operations or credits are used up: status_message says which and when new ones come. The plan has no room for more rows: delete rows or change the plan before you resume.',
		]);
	});
});

describe('sorting by text compares first 128 characters, then Row ID', () => {
	it('documents the 128-character prefix and Row ID tiebreaker in sort descriptions', () => {
		const descriptions = [
			sortProperty.description,
			nestedOption(viewCreateDescription, 'additionalFields', 'sort')?.description,
			nestedOption(viewUpdateDescription, 'updateFields', 'sort')?.description,
		];
		for (const text of descriptions) {
			expect(text).toContain('128 characters');
			expect(text).toContain('Row ID');
		}
	});
});
