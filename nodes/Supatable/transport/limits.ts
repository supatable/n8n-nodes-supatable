import { createHash } from 'crypto';
import type { Limits, Me } from '../generated/contract';
import { API_BASE_URL } from '../generated/contract';
import type { SupatableContext } from './request';
import { apiRequest, CREDENTIAL_NAME } from './request';

const MAX_KEPT = 64;
const byContext = new WeakMap<SupatableContext, Promise<Limits>>();
const byExecution = new Map<string, Promise<Limits>>();

async function credentialHash(ctx: SupatableContext): Promise<string> {
	const { baseUrl, apiKey } = await ctx.getCredentials<{ baseUrl?: string; apiKey?: string }>(
		CREDENTIAL_NAME,
	);
	const source = JSON.stringify([baseUrl || API_BASE_URL, String(apiKey ?? '').trim()]);
	return createHash('sha256').update(source).digest('hex');
}

function executionKey(ctx: SupatableContext, credHash: string): string | undefined {
	const getId = (ctx as { getExecutionId?: () => string | undefined }).getExecutionId;
	const id = typeof getId === 'function' ? getId.call(ctx) : undefined;
	return id ? `${id}\0${ctx.getNode().id}\0${credHash}` : undefined;
}

export const resetLimits = (): void => byExecution.clear();

/** Sizes and speeds of the plan, read once per node and credential in an execution. A failed read is not kept. */
export async function getLimits(ctx: SupatableContext): Promise<Limits> {
	const key = executionKey(ctx, await credentialHash(ctx));
	const kept = key ? byExecution.get(key) : byContext.get(ctx);
	if (kept) return await kept;
	const reading = apiRequest<Me>(ctx, { method: 'GET', path: '/me' }).then(({ limits }) => limits);
	if (key) {
		const oldest = byExecution.keys().next().value;
		if (byExecution.size >= MAX_KEPT && oldest !== undefined) byExecution.delete(oldest);
		byExecution.set(key, reading);
		reading.catch(() => {
			if (byExecution.get(key) === reading) byExecution.delete(key);
		});
	} else {
		byContext.set(ctx, reading);
		reading.catch(() => {
			if (byContext.get(ctx) === reading) byContext.delete(ctx);
		});
	}
	return await reading;
}
