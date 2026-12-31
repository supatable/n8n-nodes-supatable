import type { IExecuteFunctions } from 'n8n-workflow';
import type { Import } from '../../generated/contract';
import { apiPath, checkCancelled as cancelCheck, WaitClock } from '../../transport';
import { errorOf, request } from '../../transport/request';
import { hasEnded } from './hints';

export const CANCEL_HINT = 'An import that was started goes on. Stop it with Import: Cancel.';

/** Ends the step when a person stopped the execution. What was sent already goes on. */
export function checkCancelled(ctx: IExecuteFunctions, itemIndex: number): void {
	cancelCheck(ctx, itemIndex, CANCEL_HINT);
}

/** Reads the import as often as the API asks for, until it has ended or the shared clock runs out. */
export async function waitForEnd(
	ctx: IExecuteFunctions,
	started: Import,
	{ clock, itemIndex }: { clock: WaitClock; itemIndex: number },
): Promise<Import> {
	const path = apiPath`/imports/${started.id}`;
	let current = started;
	while (!hasEnded(current)) {
		checkCancelled(ctx, itemIndex);
		const ms = Math.max(1, current.poll_after_seconds ?? 1) * 1000;
		if (ms >= clock.leftMs) break;
		await clock.pause(ms);
		checkCancelled(ctx, itemIndex);
		const call = { method: 'GET' as const, path, itemIndex, clock, cancelHint: CANCEL_HINT };
		const answer = await request<Import>(ctx, call);
		checkCancelled(ctx, itemIndex);
		if ('failure' in answer) {
			if (answer.failure.outOfTime) break;
			throw errorOf(ctx, answer.failure, call);
		}
		current = answer.body;
	}
	return current;
}
