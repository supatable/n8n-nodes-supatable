import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_VERSION } from '../../../nodes/Supatable/generated/contract';
import { apiPath, apiRequest } from '../../../nodes/Supatable/transport';
import {
	dump,
	executeContext,
	failureOf,
	hookContext,
	loadOptionsContext,
	pollContext,
	problemReply,
	startStub,
	TEST_KEY,
	webhookContext,
	type StubServer,
} from '../../helpers/index.mts';

let stub: StubServer;

beforeEach(async () => {
	stub = await startStub();
});
afterEach(async () => await stub.close());

describe('a request', () => {
	it('has the key, the version of the contract and the idempotency key in its headers', async () => {
		stub.reply({ status: 201, body: { results: [] } });
		const { context } = executeContext(stub.connection());
		const body = { rows: [{ fields: { Name: 'One' } }] };
		const answer = await apiRequest(context, {
			method: 'POST',
			path: '/tables/cfg_1/rows',
			qs: { field_key: 'id' },
			body,
			idempotencyKey: 'key-1',
		});
		expect(answer).toEqual({ results: [] });
		const [sent] = stub.requests;
		expect(sent).toMatchObject({ method: 'POST', path: '/tables/cfg_1/rows?field_key=id' });
		expect(sent?.headers).toMatchObject({
			authorization: `Bearer ${TEST_KEY}`,
			'content-type': 'application/json',
			'idempotency-key': 'key-1',
			'supatable-version': API_VERSION,
		});
		expect(JSON.parse(sent?.body ?? '')).toEqual(body);
	});

	it('sends an object without properties, which n8n would leave out', async () => {
		stub.reply({ body: { count: 3 } });
		const { context } = executeContext(stub.connection());
		await apiRequest(context, { method: 'POST', path: '/tables/cfg_1/rows/count', body: {} });
		expect(stub.requests[0]?.body).toBe('{}');
	});

	it('sends neither a body nor its type nor an idempotency key when there is none', async () => {
		const { context } = executeContext(stub.connection());
		await apiRequest(context, { method: 'GET', path: '/me' });
		expect(stub.requests[0]?.body).toBe('');
		expect(stub.requests[0]?.headers).not.toHaveProperty('content-type');
		expect(stub.requests[0]?.headers).not.toHaveProperty('idempotency-key');
	});

	it('repeats the name of a list in the address and leaves out what is empty', async () => {
		const { context } = executeContext(stub.connection());
		const qs = { statuses: ['active', 'staging'], search: 'a&b=c', cursor: undefined, limit: 5 };
		await apiRequest(context, { method: 'GET', path: '/tables/cfg_1/rows', qs });
		expect(stub.requests[0]?.path).toBe(
			'/tables/cfg_1/rows?statuses=active&statuses=staging&search=a%26b%3Dc&limit=5',
		);
	});

	it('gives undefined for an answer without a body', async () => {
		stub.reply({ status: 204 });
		const { context } = executeContext(stub.connection());
		const path = '/tables/cfg_1/rows/itm_1';
		expect(await apiRequest(context, { method: 'DELETE', path })).toBeUndefined();
	});

	it('works in every kind of context a node has', async () => {
		stub.reply({ body: { ok: true } });
		const connection = stub.connection();
		const contexts = [
			executeContext(connection).context,
			hookContext(connection).context,
			loadOptionsContext(connection).context,
			pollContext(connection).context,
			webhookContext({ ...connection, call: {} }).context,
		];
		for (const context of contexts) {
			expect(await apiRequest(context, { method: 'GET', path: '/me' })).toEqual({ ok: true });
		}
	});

	it('does not follow a redirect, so the key stays with our host', async () => {
		stub.reply({ status: 302, headers: { location: 'https://example.com/' } });
		const { context } = executeContext(stub.connection());
		const error = await failureOf(apiRequest(context, { method: 'GET', path: '/me' }));
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '302' });
		expect(stub.requests).toHaveLength(1);
	});
});

describe('the address', () => {
	it.each([
		'https://api.example.com/v1',
		'https://api.supatable.co.example.com/v1',
		'https://api.supatable.co@example.com/v1',
		'https://xx.api.supatable.co/v1',
		'http://api.supatable.co/v1',
		'https://api.supatable.co/v1/',
		'https://api.supatable.co',
	])('refuses the base address %s before a request', async (baseUrl) => {
		const { context } = executeContext(stub.connection({ baseUrl }));
		const error = await failureOf(
			apiRequest(context, { method: 'GET', path: '/me', itemIndex: 2 }),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('The API Base URL is not an address of Supatable');
		expect(error).toMatchObject({ context: { itemIndex: 2 } });
		expect(stub.requests).toEqual([]);
	});

	it.each(['', '..', '.', 'r1/links/f_contacts', 'r1\\links'])(
		'refuses "%s" as an ID before a request',
		async (id) => {
			const { context } = executeContext(stub.connection());
			const path = apiPath`/tables/${id}/rows`;
			const error = await failureOf(apiRequest(context, { method: 'GET', path }));
			expect(error.message).toBe('An ID for this step is empty or not valid');
			expect(stub.requests).toEqual([]);
		},
	);

	it.each([
		'/tables/r1%2Flinks/rows',
		'/tables/r1%2flinks/rows',
		'/tables/r1%5Clinks/rows',
		'/tables/r1%5clinks/rows',
	])('refuses encoded slash or backslash in "%s" before a request', async (path) => {
		const { context } = executeContext(stub.connection());
		const error = await failureOf(apiRequest(context, { method: 'GET', path }));
		expect(error.message).toBe('An ID for this step is empty or not valid');
		expect(stub.requests).toEqual([]);
	});

	it('keeps an ID in one part of the path, whatever is in it', () => {
		expect(apiPath`/tables/${'../me?a=1#b'}/rows/${'x y'}`).toBe(
			'/tables/..%2Fme%3Fa%3D1%23b/rows/x%20y',
		);
	});
});

describe('the key', () => {
	const failures = [
		['a refusal', problemReply('invalid_credential')],
		['an answer that repeats it', problemReply('validation_failed', { detail: TEST_KEY })],
		['a title with it', problemReply('not_found', { title: `No ${TEST_KEY}` })],
		['a page of something in between', { status: 404, body: `<p>${TEST_KEY}</p>` }],
		['no answer', 'drop'],
	] as const;

	it.each(failures)('is in no error and no log after %s', async (_name, reply) => {
		stub.reply(reply);
		const { context, logs } = executeContext(stub.connection());
		const error = await failureOf(
			apiRequest(context, { method: 'POST', path: '/webhooks/whk_1/test' }),
		);
		expect(stub.requests[0]?.headers.authorization).toBe(`Bearer ${TEST_KEY}`);
		expect(dump(error)).not.toContain(TEST_KEY);
		expect(dump(error)).not.toContain('Bearer');
		expect(dump(logs)).not.toContain(TEST_KEY);
	});

	it('is in no error when n8n itself refuses the request', async () => {
		const { context } = executeContext({ ...stub.connection(), server: undefined });
		const error = await failureOf(apiRequest(context, { method: 'GET', path: '/me' }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(dump(error)).not.toContain(TEST_KEY);
	});
});

it('says what is missing when the node has no credential', async () => {
	const { context } = executeContext();
	const error = await failureOf(apiRequest(context, { method: 'GET', path: '/me' }));
	expect(error.message).toContain('does not have any credentials');
});
