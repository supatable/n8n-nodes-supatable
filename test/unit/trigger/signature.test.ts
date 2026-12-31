import { createHmac } from 'crypto';
import { describe, expect, it } from 'vitest';
import type { SignedCall } from '../../../nodes/SupatableTrigger/signature';
import { refusalOf } from '../../../nodes/SupatableTrigger/signature';

const text = (value: string) => Buffer.from(value).toString('base64');
const SECRET = `whsec_${text('example-only-not-a-real-secret-00')}`;
const OLD_SECRET = `whsec_${text('example-only-not-a-real-secret-01')}`;
/** From the documentation of Standard Webhooks. */
const PUBLISHED_EXAMPLE = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const NOW = Date.parse('2026-12-24T09:31:12.900Z');
const SECONDS = Math.floor(NOW / 1000);
const BODY = '{"id":"evt_1","type":"row.updated","name":"Zoë"}';

/** Written apart from the node: the standard's `id.timestamp.body` with the decoded secret. */
const sign = (secret: string, timestamp: number | string = SECONDS, body = BODY, id = 'evt_1') =>
	createHmac('sha256', Buffer.from(secret.slice(6), 'base64'))
		.update(`${id}.${timestamp}.${body}`, 'utf8')
		.digest('base64');

const headersOf = (signature: string, timestamp: number | string = SECONDS) => ({
	'webhook-id': 'evt_1',
	'webhook-timestamp': String(timestamp),
	'webhook-signature': signature,
});

const refusal = (more: Partial<SignedCall> = {}) =>
	refusalOf({
		headers: headersOf(`v1,${sign(SECRET)}`),
		rawBody: Buffer.from(BODY),
		secret: SECRET,
		now: NOW,
		...more,
	});

describe('a signature', () => {
	it('of the example of Standard Webhooks is right', () => {
		// https://github.com/standard-webhooks/standard-webhooks, shared by its libraries.
		const known = {
			headers: {
				'webhook-id': 'msg_p5jXN8AQM9LWM0D4loKWxJek',
				'webhook-timestamp': '1614265330',
				'webhook-signature': 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
			},
			rawBody: Buffer.from('{"test": 2432232314}'),
			secret: PUBLISHED_EXAMPLE,
			now: 1614265330_000,
		};
		expect(refusalOf(known)).toBeUndefined();
	});

	it('covers the bytes of the body, also outside ASCII', () => {
		expect(refusal()).toBeUndefined();
		expect(refusal({ rawBody: Buffer.from(BODY.replace('Zoë', 'Zoe')) })).toMatch(/wrong/);
		expect(refusal({ rawBody: Buffer.from(`${BODY} `) })).toMatch(/wrong/);
	});

	it('covers the ID and the time', () => {
		const headers = headersOf(`v1,${sign(SECRET)}`);
		expect(refusal({ headers: { ...headers, 'webhook-id': 'evt_2' } })).toMatch(/wrong/);
		const later = String(SECONDS + 1);
		expect(refusal({ headers: { ...headers, 'webhook-timestamp': later } })).toMatch(/wrong/);
	});

	it('is found at every place among several', () => {
		const [right, old] = [`v1,${sign(SECRET)}`, `v1,${sign(OLD_SECRET)}`];
		for (const list of [`${right} ${old}`, `${old} ${right}`, `v1a,x v2,y v1, ${old} ${right}`]) {
			expect(refusal({ headers: headersOf(list) })).toBeUndefined();
		}
	});

	it.each([
		['of another secret', `v1,${sign(OLD_SECRET)}`],
		['of another version', `v2,${sign(SECRET)}`],
		['without a version', sign(SECRET)],
		['that is shorter', `v1,${sign(SECRET).slice(0, -2)}`],
		['with more behind it', `v1,${sign(SECRET)}AAAA`],
		['that is empty', 'v1,'],
		['that is no text at all', ''],
		['joined by a comma', `v1,${sign(OLD_SECRET)},v1,${sign(SECRET)}`],
	])('%s is wrong', (_, signature) => {
		expect(refusal({ headers: headersOf(signature) })).toMatch(/wrong/);
	});

	it.each(['webhook-id', 'webhook-timestamp', 'webhook-signature'])('needs %s', (name) => {
		const headers = { ...headersOf(`v1,${sign(SECRET)}`), [name]: undefined };
		expect(refusal({ headers })).toBe('a signature header is missing');
	});

	it('needs a body', () => {
		expect(refusal({ rawBody: undefined })).toBe('the body is missing');
	});
});

describe('the time', () => {
	const at = (timestamp: number | string) =>
		refusal({ headers: headersOf(`v1,${sign(SECRET, timestamp)}`, timestamp) });

	it('may be 5 minutes away in both directions', () => {
		// The clock of the test is 900 ms after a full second.
		expect([at(SECONDS - 299), at(SECONDS + 300)]).toEqual([undefined, undefined]);
		expect(at(SECONDS - 300)).toMatch(/more than 5 minutes/);
		expect(at(SECONDS + 301)).toMatch(/more than 5 minutes/);
	});

	it.each(['', 'now', '-1', '1e9', `${SECONDS}.5`, `0x${SECONDS.toString(16)}`, 'NaN', ' '])(
		'"%s" is none',
		(timestamp) => expect(at(timestamp)).toBe('its time is not valid'),
	);
});

describe('a secret', () => {
	it.each([undefined, null, '', 'whsec_', 'whsec_!!!', SECRET.slice(6), 7, {}])(
		'%j opens nothing, also for a call that is signed with an empty key',
		(secret) => {
			const headers = headersOf(`v1,${sign('whsec_')}`);
			expect(refusal({ secret, headers })).toMatch(/no signing secret is stored/);
		},
	);
});
