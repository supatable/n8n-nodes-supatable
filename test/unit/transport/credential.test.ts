import type { IHttpRequestOptions } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { SupatableApi } from '../../../credentials/SupatableApi.credentials';
import { API_BASE_URL, API_VERSION } from '../../../nodes/Supatable/generated/contract';
import { API_BASE_URLS, isApiAddress } from '../../../nodes/Supatable/transport/hosts';
import { failureOf, TEST_KEY } from '../../helpers/index.mts';

const credential = new SupatableApi();
const property = (name: string) => credential.properties.find((item) => item.name === name);
const authenticate = async (options: IHttpRequestOptions, apiKey = TEST_KEY) =>
	await credential.authenticate({ apiKey }, options);

describe('the credential', () => {
	it('hides the key and offers only our addresses', () => {
		expect(property('apiKey')).toMatchObject({ typeOptions: { password: true }, required: true });
		expect(property('baseUrl')).toMatchObject({ type: 'options', default: API_BASE_URL });
		const values = (property('baseUrl')?.options ?? []).map(
			(item) => 'value' in item && item.value,
		);
		expect(values).toEqual(API_BASE_URLS);
	});

	it('puts the key only into the header and keeps what the request has', async () => {
		const options = { url: `${API_BASE_URL}/me`, headers: { 'Supatable-Version': API_VERSION } };
		expect(await authenticate(options, ` ${TEST_KEY}\n`)).toEqual({
			...options,
			disableFollowRedirect: true,
			headers: { ...options.headers, Authorization: `Bearer ${TEST_KEY}` },
		});
	});

	it('is tested with a call that needs no scope', async () => {
		const { request, rules } = credential.test;
		expect(request).toMatchObject({ baseURL: '={{$credentials.baseUrl}}', url: '/me' });
		const options = { ...request, baseURL: API_BASE_URL, url: '/me' } as IHttpRequestOptions;
		expect((await authenticate(options)).headers?.Authorization).toBe(`Bearer ${TEST_KEY}`);
		expect(rules).toMatchObject([{ type: 'responseCode', properties: { value: 401 } }]);
		expect(rules?.[0]?.properties.message).toContain('another region');
	});

	it('signs a request of the HTTP Request node and turns its redirects off', async () => {
		const options = { uri: `${API_BASE_URL}/me`, followRedirect: true, followAllRedirects: true };
		expect(await authenticate(options as unknown as IHttpRequestOptions)).toEqual({
			uri: options.uri,
			disableFollowRedirect: true,
			followRedirect: false,
			followAllRedirects: false,
			headers: { Authorization: `Bearer ${TEST_KEY}` },
		});
	});

	it.each([
		{ uri: 'https://example.com/v1/me' },
		{ uri: `${API_BASE_URL}/me`, url: 'https://example.com/v1/me' },
		{ uri: '/me', baseURL: 'https://api.example.com/v1' },
		{ uri: '' },
		{},
	])('never signs a request of the HTTP Request node to %j', async (options) => {
		const error = await failureOf(authenticate(options as unknown as IHttpRequestOptions));
		expect(error.message).toContain('can only be sent to the Supatable API');
	});

	it.each([
		{ url: '/me', baseURL: 'https://api.example.com/v1' },
		{ url: '/me', baseURL: 'https://api.supatable.co@example.com/v1' },
		{ url: '/me', baseURL: 'https://xx.api.supatable.co/v1' },
		{ url: '/me', baseURL: 'http://api.supatable.co/v1' },
		{ url: '/me', baseURL: '' },
		{ url: 'https://example.com/v1/me', baseURL: API_BASE_URL },
		{ url: '//example.com/v1/me', baseURL: API_BASE_URL },
		{ url: '/../../other', baseURL: API_BASE_URL },
	])('never signs a request to $baseURL $url', async (options) => {
		const error = await failureOf(authenticate(options));
		expect(error.message).toContain('can only be sent to the Supatable API');
		expect(error.message).not.toContain(TEST_KEY);
	});
});

it('reads an address the way it is used', () => {
	expect(isApiAddress(`${API_BASE_URL}/me`)).toBe(true);
	expect(isApiAddress('https://API.supatable.co:443/v1/me')).toBe(true);
	expect(isApiAddress('https://api.supatable.co/v10/me')).toBe(false);
	expect(isApiAddress('https://api.supatable.co:8443/v1/me')).toBe(false);
	expect(isApiAddress('https://api.supatable.co\\@example.com/v1/me')).toBe(false);
	expect(isApiAddress('not an address')).toBe(false);
});
