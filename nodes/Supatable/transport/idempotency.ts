import { createHash } from 'crypto';
import type { IExecuteFunctions } from 'n8n-workflow';

/**
 * The same for "Retry On Fail" of one execution, different for every new execution, turn of a loop,
 * operation, chunk and content.
 */
export function idempotencyKey(
	ctx: IExecuteFunctions,
	operation: string,
	chunk: number,
	body: unknown,
): string {
	const { $runIndex: runIndex } = ctx.getWorkflowDataProxy(0);
	const parts = [ctx.getExecutionId(), ctx.getNode().id, runIndex, operation, chunk, body ?? null];
	return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
