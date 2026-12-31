import { createHash, randomUUID } from 'crypto';
import type { IDataObject, IHookFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import type {
	TableSummary,
	Webhook,
	WebhookCreate,
	WebhookSecretRotate,
	WebhookUpdate,
	WebhookWithSecret,
} from '../Supatable/generated/contract';
import { problemOf } from '../Supatable/helpers/errors';
import { apiPath, apiRequest, apiRequestAll } from '../Supatable/transport';
import { errorOf, request } from '../Supatable/transport/request';
import type { Settings } from './settings';
import {
	addressOf,
	fingerprintOf,
	isBranchMatch,
	isMatch,
	isRowTrigger,
	isSettingsMatch,
	readSettings,
} from './settings';

/** Kept by n8n with the workflow. n8n keeps a test webhook apart from the one in production. */
export type Stored = {
	webhookId?: string;
	secret?: string | null;
	/** Only when a branch was chosen, because the API names the default branch as well. */
	branchId?: string;
};

type Slot = 'test' | 'production';
const SLOTS: readonly Slot[] = ['production', 'test'];

type SlotContext = {
	getWorkflowStaticData(type: string): IDataObject;
	getMode(): string;
};

const MAX_DESCRIPTION = 500;
/** Deliveries on their way are signed with the old secret too. */
const OVERLAP: WebhookSecretRotate = { overlap_hours: 1 };

function testSlotOf(data: IDataObject): Stored | undefined {
	const existing = data.test;
	return typeof existing === 'object' && existing !== null && !Array.isArray(existing)
		? (existing as Stored)
		: undefined;
}

const slotOf = (ctx: SlotContext): Slot => (ctx.getMode() === 'manual' ? 'test' : 'production');

export function storedOf(ctx: SlotContext, slot: Slot = slotOf(ctx)): Stored {
	const data = ctx.getWorkflowStaticData('node');
	if (slot !== 'test') return data;
	return testSlotOf(data) ?? {};
}

function forget(ctx: IHookFunctions, slot: Slot = slotOf(ctx)): void {
	if (slot === 'test') {
		delete ctx.getWorkflowStaticData('node').test;
		return;
	}
	const stored = storedOf(ctx, slot);
	delete stored.webhookId;
	delete stored.secret;
	delete stored.branchId;
}

function keep(ctx: IHookFunctions, { id, secret }: WebhookWithSecret, branchId?: string): void {
	if (!secret) {
		throw new NodeOperationError(ctx.getNode(), 'Supatable gave no signing secret', {
			description: 'The secret was replaced at the same moment. Turn the workflow on again.',
		});
	}
	const slot = slotOf(ctx);
	const next: Stored = {
		webhookId: id,
		secret,
		...(branchId && { branchId }),
	};
	if (slot === 'test') {
		ctx.getWorkflowStaticData('node').test = next;
		return;
	}
	forget(ctx, slot);
	Object.assign(storedOf(ctx, slot), next);
}

function markerOf(ctx: IHookFunctions, slot: Slot = slotOf(ctx)): string {
	const tag = slot === 'test' ? 'test' : 'prod';
	const source = JSON.stringify([ctx.getWorkflow().id ?? '', ctx.getNode().id, slot]);
	const hash = createHash('sha256').update(source).digest('hex').slice(0, 8);
	return `${tag}-${hash}`;
}

const isOwned = (webhook: Webhook, marker: string): boolean => {
	const text = webhook.description ?? '';
	return !webhook.has_delivery_token && text.startsWith('n8n: ') && text.endsWith(` (${marker})`);
};

const canOwn = (webhook: Webhook, marker: string): boolean => {
	if (webhook.has_delivery_token) return false;
	const text = webhook.description ?? '';
	return !text.startsWith('n8n: ') || isOwned(webhook, marker);
};

async function webhooksAt(ctx: IHookFunctions, address: string): Promise<Webhook[]> {
	const webhooks: Webhook[] = [];
	const qs = { url_fingerprint: fingerprintOf(address) };
	const call = { method: 'GET' as const, path: '/webhooks', qs };
	for await (const page of apiRequestAll<Webhook>(ctx, call)) webhooks.push(...page);
	return webhooks;
}

async function remove(ctx: IHookFunctions, id: string): Promise<void> {
	const call = { method: 'DELETE' as const, path: apiPath`/webhooks/${id}` };
	const answer = await request(ctx, call);
	if ('failure' in answer) {
		if (answer.failure.problem.code !== 'not_found') throw errorOf(ctx, answer.failure, call);
		ctx.logger.info(`Supatable has no webhook ${id} any more, so there is nothing to remove`);
	}
	for (const slot of SLOTS) {
		if (storedOf(ctx, slot).webhookId === id) forget(ctx, slot);
	}
}

/** Reads the table's default branch, distinguishing missing schema:read scope from other failures. */
async function defaultBranchOf(
	ctx: IHookFunctions,
	tableId: string,
): Promise<{ branchId?: string; missingScope?: boolean }> {
	const answer = await request<TableSummary>(ctx, {
		method: 'GET',
		path: apiPath`/tables/${tableId}`,
	});
	if ('failure' in answer) {
		return { missingScope: answer.failure.problem.code === 'missing_scope' };
	}
	return { branchId: answer.body.default_branch_id || undefined };
}

async function adoptable(
	ctx: IHookFunctions,
	candidates: readonly Webhook[],
	wanted: Settings,
): Promise<Webhook | undefined> {
	if (candidates.length === 0) return undefined;
	if (wanted.table_id !== null && !wanted.branch_id) {
		const { branchId, missingScope } = await defaultBranchOf(ctx, wanted.table_id);
		if (missingScope && candidates.length === 1) return candidates[0];
		return candidates.find((item) => isBranchMatch(item, wanted, branchId));
	}
	return candidates.find((item) => isBranchMatch(item, wanted));
}

/** After a lost answer the same key gives the same secret, so the key is made once for each call. */
const replaceSecret = async (ctx: IHookFunctions, id: string): Promise<WebhookWithSecret> =>
	await apiRequest<WebhookWithSecret>(ctx, {
		method: 'POST',
		path: apiPath`/webhooks/${id}/rotate-secret`,
		body: OVERLAP,
		idempotencyKey: randomUUID(),
	});

async function start(ctx: IHookFunctions, id: string): Promise<void> {
	const body: WebhookUpdate = { state: 'active' };
	await apiRequest(ctx, { method: 'PATCH', path: apiPath`/webhooks/${id}`, body });
}

/**
 * Finds the webhook of this trigger and makes it work again when it stands still or its secret is lost.
 * One of ours with other settings is removed: it would take a place of the plan and send events here
 * that nobody can check.
 */
export async function checkWebhook(ctx: IHookFunctions): Promise<boolean> {
	const wanted = readSettings(ctx);
	const stored = storedOf(ctx);
	const marker = markerOf(ctx);
	const address = addressOf(ctx);
	const found = await webhooksAt(ctx, address);
	const matched = found.find(({ id }) => id === stored.webhookId);
	const own = matched && canOwn(matched, marker) ? matched : undefined;
	if (stored.webhookId && !own) forget(ctx);
	const isKept = own !== undefined && isMatch(own, wanted, stored.branchId);
	const candidates = isKept
		? []
		: found.filter((item) => item !== own && isOwned(item, marker) && isSettingsMatch(item, wanted));
	const webhook = isKept ? own : await adoptable(ctx, candidates, wanted);
	const stale = found.filter(
		(item) => item !== webhook && (item === own || isOwned(item, marker)),
	);
	for (const item of stale) await remove(ctx, item.id);
	if (!webhook) return false;
	if (webhook.state !== 'active') await start(ctx, webhook.id);
	const isKnown = isKept && stored.secret?.slice(-4) === webhook.secret_last_four;
	if (!isKnown) keep(ctx, await replaceSecret(ctx, webhook.id), wanted.branch_id);
	return true;
}

/** Readable label with a marker tying the webhook to this workflow, node and mode. */
function descriptionOf(ctx: IHookFunctions): string {
	const prefix = 'n8n: ';
	const suffix = ` (${markerOf(ctx)})`;
	const fallback = isRowTrigger(ctx) ? 'Row events' : 'Run events';
	const label = (ctx.getWorkflow().name?.trim() || fallback).slice(
		0,
		MAX_DESCRIPTION - prefix.length - suffix.length,
	);
	return `${prefix}${label}${suffix}`;
}

export async function createWebhook(ctx: IHookFunctions): Promise<boolean> {
	const settings = readSettings(ctx);
	const body: WebhookCreate = {
		url: addressOf(ctx),
		description: descriptionOf(ctx),
		...settings,
	};
	const webhook = await apiRequest<WebhookWithSecret>(ctx, {
		method: 'POST',
		path: '/webhooks',
		body,
		idempotencyKey: randomUUID(),
	});
	keep(ctx, webhook, settings.branch_id);
	return true;
}

export async function deleteWebhook(ctx: IHookFunctions): Promise<boolean> {
	const address = ctx.getNodeWebhookUrl('default') ?? '';
	if (!address.startsWith('https://')) return true;
	const storedIds = SLOTS.map((slot) => storedOf(ctx, slot).webhookId).filter(
		(id): id is string => Boolean(id),
	);
	let found: Webhook[];
	try {
		found = await webhooksAt(ctx, address);
	} catch {
		const stored = storedIds.length > 0 ? ` (${storedIds.join(', ')})` : '';
		ctx.logger.warn(
			`Could not list webhooks at this address during deactivation${stored}; leaving them untouched`,
		);
		return true;
	}
	for (const item of found) {
		const isMine = SLOTS.some((slot) => {
			const marker = markerOf(ctx, slot);
			return (
				isOwned(item, marker) ||
				(storedOf(ctx, slot).webhookId === item.id && canOwn(item, marker))
			);
		});
		if (!isMine) continue;
		try {
			await remove(ctx, item.id);
		} catch (error) {
			const code = problemOf(error)?.code;
			const detail = code ? ` (${code})` : '';
			ctx.logger.warn(
				`Could not remove webhook ${item.id} during deactivation${detail}; leaving it stored`,
			);
		}
	}
	return true;
}
