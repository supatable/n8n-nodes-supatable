import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import type { Outcome } from '../../helpers/batch';
import { eachItem } from '../../helpers/batch';
import { apiPath, apiRequest } from '../../transport';
import { readText } from './requests';

/**
 * Sends equal requests of several items once. Run: Start gives all items of a group the same run, so
 * without this a retry of it would start one run for each of them.
 */
export async function eachItemOnce<C extends object>(
	ctx: IExecuteFunctions,
	read: (itemIndex: number) => C,
	send: (call: C, itemIndex: number) => Promise<IDataObject>,
): Promise<Outcome<IDataObject>[]> {
	const sent = new Map<string, Promise<IDataObject>>();
	return await eachItem(ctx, async (itemIndex) => {
		const call = read(itemIndex);
		const name = JSON.stringify(call);
		const answer = sent.get(name) ?? send(call, itemIndex);
		sent.set(name, answer);
		return await answer;
	});
}

/** Asks for the same change of each run. Items with the same run share one request. */
export const changeEachRun = async (
	ctx: IExecuteFunctions,
	action: 'cancel' | 'pause' | 'resume' | 'undo',
): Promise<Outcome<IDataObject>[]> =>
	await eachItemOnce(
		ctx,
		(itemIndex) => {
			const run = apiPath`/runs/${readText(ctx, itemIndex, 'runId') ?? ''}`;
			return { path: `${run}/${action}` };
		},
		async ({ path }, itemIndex) => await apiRequest(ctx, { method: 'POST', path, itemIndex }),
	);
