import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { deepCopy } from 'n8n-workflow';
import { choiceOf } from '../../descriptions/choice';
import { showFor } from '../../descriptions/common';
import type { Run, RunRetry } from '../../generated/contract';
import type { Outcome } from '../../helpers/batch';
import { eachItem, nodeError, outputItems } from '../../helpers/batch';
import { apiPath, apiRequest, checkCancelled, idempotencyKey, isCancelled } from '../../transport';
import type { OperationHandler } from '../types';
import { maxEstimate, requestKey, runId } from './inputs';
import { readRequestKey, sharedKeyError } from '../../helpers/requestKeys';
import { readMaxEstimate, readText } from './requests';
import { hintAtEnd, withStarted } from './started';

export const description: INodeProperties[] = showFor(
	'run',
	['retry'],
	[
		runId,
		{
			displayName: 'Rows',
			name: 'retryRows',
			type: 'options',
			options: [
				{
					name: 'All Rows',
					value: 'all',
					description:
						'Every row again, also those that were filled or not reached. Uses credits again. Notes and replies sent to a connected app before are sent again.',
				},
				{
					name: 'Failed Rows Only',
					value: 'failed',
					description: 'An error when no row failed, and nothing starts',
				},
			],
			default: 'failed',
			description:
				'Which rows of the old run to use. The new run has the settings that the enrichment has now.',
		},
		maxEstimate,
		{
			displayName: 'Options',
			name: 'options',
			type: 'collection',
			placeholder: 'Add option',
			default: {},
			options: [requestKey],
		},
	],
);

type RetryCall = { path: string; body: RunRetry; own?: string; itemIndex: number };

function retryGroups(asked: readonly RetryCall[]): RetryCall[][] {
	const groups = new Map<string, RetryCall[]>();
	for (const item of asked) {
		const name = JSON.stringify([item.path, item.body, item.own]);
		const known = groups.get(name);
		if (known) known.push(item);
		else groups.set(name, [item]);
	}
	return [...groups.values()];
}

function sharedRetryKeys(groups: readonly RetryCall[][]): Set<string> {
	const counts = new Map<string, number>();
	for (const [first] of groups) {
		if (first.own !== undefined) counts.set(first.own, (counts.get(first.own) ?? 0) + 1);
	}
	return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([key]) => key));
}

async function sendRetryGroup(
	ctx: IExecuteFunctions,
	group: readonly RetryCall[],
	started: IDataObject[],
): Promise<Outcome<IDataObject>[]> {
	const [{ path, body, own, itemIndex }] = group;
	const key = own ?? idempotencyKey(ctx, 'run.retry', itemIndex, { path, body });
	try {
		const run = await apiRequest(ctx, {
			method: 'POST',
			path,
			body,
			idempotencyKey: key,
			itemIndex,
		});
		started.push(run);
		return group.map((item) => ({ itemIndex: item.itemIndex, result: run }));
	} catch (caught) {
		const error = nodeError(ctx.getNode(), caught, itemIndex);
		if (isCancelled(ctx) || !ctx.continueOnFail()) throw error;
		return group.map((item) => ({
			itemIndex: item.itemIndex,
			error: nodeError(ctx.getNode(), caught, item.itemIndex),
		}));
	}
}

export const execute: OperationHandler = async function () {
	const read = await eachItem(this, (itemIndex) => {
		const rows = choiceOf(
			this.getNode(),
			'Rows',
			this.getNodeParameter('retryRows', itemIndex, 'failed'),
			['all', 'failed'] as const,
			{ itemIndex },
		);
		const body: RunRetry = { rows, ...readMaxEstimate(this, itemIndex) };
		const path = apiPath`/runs/${readText(this, itemIndex, 'runId') ?? ''}/retry`;
		return { path, body, own: readRequestKey(this, itemIndex) };
	});
	const asked = read.flatMap((outcome) =>
		'error' in outcome ? [] : [{ ...outcome.result, itemIndex: outcome.itemIndex }],
	);
	const outcomes: Outcome<IDataObject>[] = read.flatMap((outcome) =>
		'error' in outcome ? [outcome] : [],
	);
	const groups = retryGroups(asked);
	const shared = sharedRetryKeys(groups);
	if (shared.size > 0 && !this.continueOnFail()) {
		const first = asked.find(({ own }) => own !== undefined && shared.has(own));
		throw sharedKeyError(this, first?.own ?? '', first?.itemIndex ?? 0);
	}
	const started: IDataObject[] = [];
	try {
		for (const group of groups) {
			checkCancelled(this, group[0].itemIndex);
			const [{ own }] = group;
			if (own !== undefined && shared.has(own)) {
				outcomes.push(
					...group.map(({ itemIndex }) => ({ itemIndex, error: sharedKeyError(this, own, itemIndex) })),
				);
			} else {
				outcomes.push(...(await sendRetryGroup(this, group, started)));
			}
		}
		hintAtEnd(this, started as Run[]);
		return outputItems(outcomes, (run) => deepCopy(run));
	} catch (error) {
		throw withStarted(error, started);
	}
};
