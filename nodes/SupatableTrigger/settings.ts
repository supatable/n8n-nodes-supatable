import { createHash } from 'crypto';
import type { IDataObject, IHookFunctions, IWebhookFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import type { RowStatus, Webhook, WebhookCreate } from '../Supatable/generated/contract';
import { idFrom } from '../Supatable/descriptions/address';
import { choiceOf } from '../Supatable/descriptions/choice';

/** What the webhook of a trigger reports. Every list is there, so that an empty filter counts too. */
export type Settings = Required<
	Pick<
		WebhookCreate,
		'event_types' | 'field_ids' | 'statuses' | 'enrichment_ids' | 'exclude_sources'
	>
> & { table_id: string | null; branch_id?: string };

export const isRowTrigger = (ctx: IHookFunctions | IWebhookFunctions): boolean =>
	choiceOf(
		ctx.getNode(),
		'Trigger On',
		ctx.getNodeParameter('triggerOn', 'rowEvents'),
		['rowEvents', 'runEvents'] as const,
	) === 'rowEvents';

/** An expression can give one text where the list gives several. */
function listOf(ctx: IHookFunctions, name: string): string[] {
	const texts = [ctx.getNodeParameter(name, [])].flat().map((item) => String(item ?? '').trim());
	return [...new Set(texts.filter((text) => text !== ''))];
}

function refuse(ctx: IHookFunctions, message: string, description: string): never {
	throw new NodeOperationError(ctx.getNode(), message, { description });
}

export function readSettings(ctx: IHookFunctions): Settings {
	const isRow = isRowTrigger(ctx);
	const events = listOf(ctx, isRow ? 'rowEvents' : 'runEvents');
	if (events.length === 0) {
		refuse(ctx, 'No event is chosen', 'Choose at least one event that starts the workflow.');
	}
	const tableId = idFrom(ctx.getNode(), 'table', ctx.getNodeParameter('tableId', ''));
	if (isRow && !tableId) {
		refuse(ctx, 'No table is chosen', 'Choose the table whose rows start the workflow.');
	}
	const options = ctx.getNodeParameter('options', {}) as IDataObject;
	const branchId = String(options.branchId ?? '').trim();
	if ('branchId' in options && branchId === '') {
		refuse(
			ctx,
			'Branch is empty',
			'Without it the default branch of the table would be used. Choose a branch, or remove the option.',
		);
	}
	if (branchId && !tableId) {
		refuse(
			ctx,
			'Branch needs a table',
			'Choose a table to watch a specific branch, or remove Branch from Options.',
		);
	}
	const ignoresRuns = isRow && ctx.getNodeParameter('options.ignoreRuns', false) === true;
	return {
		event_types: events,
		table_id: tableId ?? null,
		...(branchId && { branch_id: branchId }),
		field_ids: isRow ? listOf(ctx, 'options.fieldIds') : [],
		statuses: isRow ? (listOf(ctx, 'options.statuses') as RowStatus[]) : [],
		enrichment_ids: isRow ? [] : listOf(ctx, 'enrichmentIds'),
		exclude_sources: ignoresRuns ? ['run'] : [],
	};
}

const isSame = (one: readonly string[], two: readonly string[]): boolean =>
	JSON.stringify([...new Set(one)].sort()) === JSON.stringify([...new Set(two)].sort());

/** True when a webhook reports the same table, events and filters, without checking the branch. */
export function isSettingsMatch(webhook: Webhook, wanted: Settings): boolean {
	return (
		webhook.table_id === wanted.table_id &&
		isSame(webhook.event_types, wanted.event_types) &&
		isSame(webhook.field_ids, wanted.field_ids) &&
		isSame(webhook.statuses, wanted.statuses) &&
		isSame(webhook.enrichment_ids, wanted.enrichment_ids) &&
		isSame(webhook.exclude_sources, wanted.exclude_sources)
	);
}

/** True when an unowned webhook sits on the wanted branch, using the table's default branch if blank. */
export function isBranchMatch(
	webhook: Webhook,
	wanted: Settings,
	defaultBranchId?: string,
): boolean {
	if (wanted.table_id === null) return webhook.branch_id === null;
	const branchId = wanted.branch_id ?? defaultBranchId;
	return branchId !== undefined && webhook.branch_id === branchId;
}

/**
 * True when an owned webhook reports exactly this. Its branch is always named, also when nobody
 * chose one, so `chosenBranch` says which branch was asked for when it was made.
 */
export function isMatch(webhook: Webhook, wanted: Settings, chosenBranch?: string): boolean {
	const { branch_id: branchId } = wanted;
	return (
		isSettingsMatch(webhook, wanted) &&
		(branchId ? webhook.branch_id === branchId : !chosenBranch)
	);
}

/** The address of this trigger. It is a secret, so no message and no log names it. */
export function addressOf(ctx: IHookFunctions): string {
	const address = ctx.getNodeWebhookUrl('default') ?? '';
	if (address.startsWith('https://')) return address;
	return refuse(
		ctx,
		'Supatable sends events only to a public HTTPS address',
		'This n8n gives its triggers an address without HTTPS. Set N8N_WEBHOOK_URL of n8n (WEBHOOK_URL before n8n 2.35.0) to its public address that starts with https://.',
	);
}

export const fingerprintOf = (address: string): string =>
	createHash('sha256').update(address).digest('hex');
