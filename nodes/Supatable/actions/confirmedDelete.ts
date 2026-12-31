import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { deepCopy, NodeOperationError } from 'n8n-workflow';
import type { ImpactToken } from '../generated/contract';
import type { Outcome } from '../helpers/batch';
import { eachItem, outputItems } from '../helpers/batch';
import type { ApiRequest } from '../transport';
import { apiRequest } from '../transport';
import { errorOf, request } from '../transport/request';
import { eachItemOnce } from './run/once';
import type { OperationHandler } from './types';

/** `lost` says what goes away and what can bring it back; `changed` says when the impact token is stale. */
export const confirmSwitch = (
	lost: string,
	changed = 'something new uses it in that moment, it was empty and is not any more, or a run became active when none was',
): INodeProperties => ({
	displayName: 'I Understand That This Deletes Data',
	name: 'confirmed',
	type: 'boolean',
	noDataExpression: true,
	default: false,
	required: true,
	description: `Whether the step may delete. Takes no expression, so only the person who builds the workflow can turn it on. When off, it is an error and nothing is sent. When on, the step reads what would be lost and deletes at once, so nobody sees the impact before. If ${changed}, the step fails and nothing is deleted. ${lost}`,
});

/** `id` is that of the field, table or workbook, because the answer of the API does not have it. */
type Call = Pick<ApiRequest, 'path' | 'qs'> & {
	id: string;
	/** Numbers of the impact that the API counts only when asked, and only before the delete. */
	counted?: readonly string[];
};
type Deletion = { deleted: boolean; impact: IDataObject; impact_token: ImpactToken };

function requireConfirmed(ctx: IExecuteFunctions, itemIndex: number): void {
	if (ctx.getNodeParameter('confirmed', itemIndex, false) === true) return;
	throw new NodeOperationError(ctx.getNode(), 'This step deletes data and was not confirmed', {
		description: 'Nothing was deleted. Turn on "I Understand That This Deletes Data".',
		itemIndex,
	});
}

/**
 * Asks what would be lost and sends the answer's token with the delete. When something new uses the
 * object in between, the API refuses and nothing is deleted.
 */
async function deleteWithToken(
	ctx: IExecuteFunctions,
	{ id, path, qs, counted }: Call,
	itemIndex: number,
): Promise<IDataObject> {
	const call = { method: 'DELETE' as const, path, itemIndex };
	const dryRun = await apiRequest<Deletion>(ctx, {
		...call,
		qs: { ...qs, dry_run: true, ...(counted && { count_content: true }) },
	});
	if (dryRun.deleted) return { id, ...dryRun };
	const { impact, impact_token: token } = dryRun;
	const nextQs = token ? { ...qs, impact_token: token } : qs;
	const sent = { ...call, ...(nextQs && { qs: nextQs }) };
	const answer = await request<IDataObject>(ctx, sent);
	if (!('failure' in answer)) {
		if (!counted) return { id, ...answer.body };
		const counts = Object.fromEntries(counted.map((name) => [name, impact[name] ?? null]));
		return { id, ...answer.body, impact: { ...(answer.body.impact as IDataObject), ...counts } };
	}
	const { problem, wasLost } = answer.failure;
	// It was there a moment ago, so the attempt without an answer has deleted it.
	if (wasLost && problem.code === 'not_found') {
		return { id, deleted: true, impact, impact_token: null };
	}
	throw errorOf(ctx, answer.failure, sent);
}

const targetOf = ({ id, path, qs }: Call): string => JSON.stringify({ id, path, qs });

function countedByTarget(outcomes: readonly Outcome<Call>[]): Map<string, string[]> {
	const counts = new Map<string, Set<string>>();
	for (const outcome of outcomes) {
		if ('error' in outcome || !outcome.result.counted?.length) continue;
		const key = targetOf(outcome.result);
		const fields = counts.get(key) ?? new Set<string>();
		for (const field of outcome.result.counted) fields.add(field);
		counts.set(key, fields);
	}
	return new Map([...counts].map(([key, fields]) => [key, [...fields]]));
}

/** Deletes a field, a table or a workbook for each item, and the same one only once. */
export const deleteConfirmed = (
	read: (ctx: IExecuteFunctions, itemIndex: number) => Call,
): OperationHandler =>
	async function () {
		const asked = await eachItem(this, (itemIndex) => {
			requireConfirmed(this, itemIndex);
			return read(this, itemIndex);
		});
		const counted = countedByTarget(asked);
		const outcomes = await eachItemOnce(
			this,
			(itemIndex) => {
				const outcome = asked[itemIndex];
				if ('error' in outcome) throw outcome.error;
				const { id, path, qs } = outcome.result;
				const fields = counted.get(targetOf(outcome.result));
				return { id, path, qs, ...(fields && { counted: fields }) };
			},
			async (call, itemIndex) => await deleteWithToken(this, call, itemIndex),
		);
		return outputItems(outcomes, (result) => deepCopy(result));
	};
