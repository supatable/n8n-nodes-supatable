import { createHmac, timingSafeEqual } from 'crypto';

const PREFIX = 'whsec_';
const VERSION = 'v1,';
/** Seconds a delivery may be away from now, in the past and in the future. */
const TOLERANCE = 300;

export type SignedCall = {
	headers: Record<string, string | string[] | undefined>;
	/** The bytes as they arrived. Text that was parsed and written again has another signature. */
	rawBody: Buffer | undefined;
	secret: unknown;
	/** Milliseconds, as `Date.now()` gives them. */
	now: number;
};

function keyOf(secret: unknown): Buffer | undefined {
	if (typeof secret !== 'string' || !secret.startsWith(PREFIX)) return undefined;
	const key = Buffer.from(secret.slice(PREFIX.length), 'base64');
	return key.length > 0 ? key : undefined;
}

function isEqual(one: string, two: string): boolean {
	const [left, right] = [Buffer.from(one), Buffer.from(two)];
	return left.length === right.length && timingSafeEqual(left, right);
}

/** Why a call cannot be trusted, undefined when its signature is right. The text holds no secret. */
export function refusalOf({ headers, rawBody, secret, now }: SignedCall): string | undefined {
	const {
		'webhook-id': id,
		'webhook-timestamp': timestamp,
		'webhook-signature': signatures,
	} = headers;
	const key = keyOf(secret);
	if (!key) return 'no signing secret is stored, so turn the workflow off and on again';
	if (typeof id !== 'string' || typeof timestamp !== 'string' || typeof signatures !== 'string') {
		return 'a signature header is missing';
	}
	if (!rawBody) return 'the body is missing';
	if (!/^\d+$/.test(timestamp)) return 'its time is not valid';
	if (Math.abs(now / 1000 - Number(timestamp)) > TOLERANCE) {
		return 'its time is more than 5 minutes away from the clock of this server';
	}
	const expected = createHmac('sha256', key)
		.update(`${id}.${timestamp}.`)
		.update(rawBody)
		.digest('base64');
	// While a secret is replaced there is one signature for each. All are compared, in the same time.
	const matches = signatures
		.split(' ')
		.filter((item) => item.startsWith(VERSION))
		.map((item) => isEqual(item.slice(VERSION.length), expected));
	return matches.includes(true) ? undefined : 'its signature is wrong';
}
