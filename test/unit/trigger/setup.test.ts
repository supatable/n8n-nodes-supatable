import { createHash } from 'crypto';
import type { IDataObject, INodeParameters } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SupatableTrigger } from '../../../nodes/SupatableTrigger/SupatableTrigger.node';
import type { StubServer } from '../../helpers/index.mts';
import {
	dump,
	failureOf,
	hookContext,
	problemReply,
	startStub,
	TEST_KEY,
} from '../../helpers/index.mts';

const node = new SupatableTrigger();
const { checkExists, create, delete: remove } = node.webhookMethods.default;
const ADDRESS = 'https://hooks.example.com/webhook/0b1c-secret-path';
const EXAMPLE = 'whsec_ZXhhbXBsZS1vbmx5LW5vdC1hLXJlYWwtc2VjcmV0LTAw';

let stub: StubServer;
beforeEach(async () => {
	stub = await startStub();
});
afterEach(async () => await stub.close());

const table = { __rl: true as const, mode: 'id' as const, value: 'cfg_1' };
const hook = (
	parameters: INodeParameters = {},
	{ staticData = {}, webhookUrl = ADDRESS }: { staticData?: IDataObject; webhookUrl?: string } = {},
) =>
	hookContext({
		...stub.connection(),
		description: node.description,
		parameters: { tableId: table, rowEvents: ['row.created'], ...parameters },
		staticData,
		webhookUrl,
	});

describe('before a request', () => {
	it.each([
		['No event is chosen', { rowEvents: [] }],
		['No event is chosen', { triggerOn: 'runEvents' }],
		['No table is chosen', { tableId: { ...table, value: '' } }],
		['This is not the ID of a table', { tableId: { ...table, value: '../me' } }],
	] as [string, INodeParameters][])('it stops with "%s" for %j', async (message, parameters) => {
		for (const method of [checkExists, create]) {
			const error = await failureOf(method.call(hook(parameters).context));
			expect(error).toBeInstanceOf(NodeOperationError);
			expect(error.message).toBe(message);
		}
		expect(stub.requests).toEqual([]);
	});

	it('it says how to get an address with HTTPS, and does not show the address', async () => {
		const webhookUrl = 'http://localhost:5678/webhook/0b1c-secret-path';
		for (const method of [checkExists, create]) {
			const error = await failureOf(method.call(hook({}, { webhookUrl }).context));
			expect(error).toMatchObject({ description: expect.stringContaining('WEBHOOK_URL') });
			expect(dump(error)).not.toContain('0b1c-secret-path');
		}
		expect(stub.requests).toEqual([]);
	});
});

describe('the webhook', () => {
	const answer = { id: 'whe_1', secret: EXAMPLE };

	it('has the name of the workflow with its marker, and every list also when it is empty', async () => {
		stub.reply({ status: 201, body: answer });
		await create.call(hook().context);
		expect(JSON.parse(stub.requests[0]?.body ?? '')).toEqual({
			url: ADDRESS,
			description: expect.stringMatching(/^n8n: Test workflow \(prod-[0-9a-f]{8}\)$/),
			event_types: ['row.created'],
			table_id: 'cfg_1',
			field_ids: [],
			statuses: [],
			enrichment_ids: [],
			exclude_sources: [],
		});
	});

	it('is made once after a lost answer, because the key stays the same', async () => {
		stub.reply('drop', { status: 201, body: answer });
		const { context, staticData } = hook();
		await create.call(context);
		const keys = stub.requests.map(({ headers }) => headers['idempotency-key']);
		expect(keys).toHaveLength(2);
		expect(keys[0]).toMatch(/^[\w-]{36}$/);
		expect(keys[1]).toBe(keys[0]);
		expect(staticData).toEqual({ webhookId: 'whe_1', secret: EXAMPLE });
	});

	it('without a secret is not kept, so the next start asks for a new one', async () => {
		stub.reply({ status: 201, body: { ...answer, secret: null } });
		const { context, staticData } = hook();
		expect((await failureOf(create.call(context))).message).toBe(
			'Supatable gave no signing secret',
		);
		expect(staticData).toEqual({});
	});

	it('stays known without failing when listing webhooks is refused', async () => {
		stub.reply(problemReply('role_forbidden'));
		const { context, staticData, logs } = hook(
			{},
			{ staticData: { webhookId: 'whe_1', secret: EXAMPLE } },
		);
		expect(await remove.call(context)).toBe(true);
		expect(staticData).toEqual({ webhookId: 'whe_1', secret: EXAMPLE });
		expect(logs).toEqual([{ level: 'warn', message: expect.stringContaining('whe_1') }]);
		expect(stub.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
			`GET /webhooks?url_fingerprint=${createHash('sha256').update(ADDRESS).digest('hex')}&limit=100`,
		]);
	});

	it('stays known without failing when deleting it is refused', async () => {
		const fingerprint = createHash('sha256').update(ADDRESS).digest('hex');
		stub.reply(
			{
				status: 200,
				body: {
					data: [
						{
							id: 'whe_1',
							description: null,
							has_delivery_token: false,
							url_fingerprint: fingerprint,
						},
					],
				},
			},
			problemReply('role_forbidden'),
		);
		const { context, staticData, logs } = hook(
			{},
			{ staticData: { webhookId: 'whe_1', secret: EXAMPLE } },
		);
		expect(await remove.call(context)).toBe(true);
		expect(staticData).toEqual({ webhookId: 'whe_1', secret: EXAMPLE });
		expect(logs).toEqual([{ level: 'warn', message: expect.stringContaining('whe_1') }]);
		expect(dump(logs)).not.toContain('0b1c-secret-path');
		expect(dump(logs)).not.toContain(ADDRESS);
		expect(stub.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
			`GET /webhooks?url_fingerprint=${fingerprint}&limit=100`,
			'DELETE /webhooks/whe_1',
		]);
	});

	it('does nothing on deactivation when the address is not HTTPS', async () => {
		const { context, staticData, logs } = hook(
			{},
			{
				staticData: { webhookId: 'whe_1', secret: EXAMPLE },
				webhookUrl: 'http://localhost:5678/webhook/0b1c-secret-path',
			},
		);
		expect(await remove.call(context)).toBe(true);
		expect(staticData).toEqual({ webhookId: 'whe_1', secret: EXAMPLE });
		expect(logs).toEqual([]);
		expect(stub.requests).toEqual([]);
	});

	it('looks for an unsaved webhook at its address even when none was stored', async () => {
		stub.reply({ body: { data: [] } });
		const { context, logs } = hook();
		expect(await remove.call(context)).toBe(true);
		expect(logs).toEqual([]);
		expect(stub.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
			`GET /webhooks?url_fingerprint=${createHash('sha256').update(ADDRESS).digest('hex')}&limit=100`,
		]);
	});

	it('leaves no secret, address or key in errors and logs', async () => {
		stub.reply(problemReply('validation_failed'));
		const { context, logs } = hook();
		const error = await failureOf(create.call(context));
		for (const secret of ['0b1c-secret-path', TEST_KEY, EXAMPLE]) {
			expect(dump([error, logs])).not.toContain(secret);
		}
	});
});
