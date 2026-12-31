import { NodeOperationError, sleep } from 'n8n-workflow';
import type { SupatableContext } from './request';

/** True when the execution has a cancel signal that has been aborted. */
export function isCancelled(ctx: SupatableContext): boolean {
	if (!('getExecutionCancelSignal' in ctx)) return false;
	const getSignal = (ctx as { getExecutionCancelSignal?: () => AbortSignal | undefined })
		.getExecutionCancelSignal;
	return getSignal?.call(ctx)?.aborted === true;
}

export function checkCancelled(
	ctx: SupatableContext,
	itemIndex?: number,
	description?: string,
): void {
	if (!isCancelled(ctx)) return;
	throw new NodeOperationError(ctx.getNode(), 'The execution was cancelled', {
		...(description && { description }),
		itemIndex,
	});
}

/** Tracks one shared time budget across HTTP requests and retry or polling pauses. */
export class WaitClock {
	#elapsed = 0;

	constructor(readonly maxMs: number) {}

	get leftMs(): number {
		return Math.max(0, this.maxMs - this.#elapsed);
	}

	spend(ms: number): void {
		if (ms > 0) this.#elapsed += ms;
	}

	async pause(ms: number): Promise<void> {
		const delay = Math.min(ms, this.leftMs);
		if (delay <= 0) return;
		await sleep(delay);
		this.spend(delay);
	}
}
