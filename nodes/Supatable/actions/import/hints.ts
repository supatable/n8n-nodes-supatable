import type { IExecuteFunctions } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import type { Import } from '../../generated/contract';

export const hasEnded = ({ poll_after_seconds: seconds }: Import): boolean => seconds === null;

const unique = (imports: readonly Import[]) => [
	...new Map(imports.map((item) => [item.id, item])).values(),
];

const refusedRows = ({ failed, rows_total: total, id }: Import) => `${failed} of ${total} (${id})`;
const saved = ({ created, updated, unchanged }: Import) => created + updated + unchanged;

/** An import that ended badly is no error of the step, so the step says it here. */
export function hintAtFailures(ctx: IExecuteFunctions, imports: readonly Import[]): void {
	const ended = unique(imports).filter(hasEnded);
	// An import that could not start counts all its rows as failed and has no results to look at.
	const refused = ended.filter(
		(item) => item.failed > 0 && (item.failure_reason === null || saved(item) > 0),
	);
	const messages = ended
		.filter((item) => item.failure_reason !== null)
		.map((item) => {
			const { id, status, rows_total: total, failure_reason: reason } = item;
			return `The import ${id} ended early (${status}), with ${saved(item)} of ${total} rows saved. ${reason}`;
		});
	if (refused.length > 0) {
		const parts = refused.map(refusedRows).join(', ');
		messages.unshift(
			`Rows that were not written: ${parts}. Import: Get Results lists them with the reason.`,
		);
	}
	for (const message of messages) {
		ctx.addExecutionHints({ message, location: 'outputPane', type: 'warning' });
	}
}

/** Tells which imports go on after the step, and how to see their end. One wait is often not enough. */
export function hintAtOpenImports(ctx: IExecuteFunctions, imports: readonly Import[]): void {
	const open = unique(imports).filter((item) => !hasEnded(item));
	if (open.length === 0) return;
	const seconds = Math.max(...open.map((item) => item.poll_after_seconds ?? 0));
	const names = open.map(({ id }) => id).join(', ');
	const what =
		open.length === 1
			? 'This import has not ended and goes on'
			: 'These imports have not ended and go on';
	ctx.addExecutionHints({
		message: `${what} after this step: ${names}. Wait ${seconds} seconds (poll_after_seconds), then use Import: Get, and repeat both until poll_after_seconds is empty.`,
		location: 'outputPane',
		type: 'info',
	});
}

/** Names what an error would hide, so that nobody imports these rows again. */
export function withImports(error: unknown, imports: readonly Import[], unsent: number): unknown {
	const isOurs = error instanceof NodeApiError || error instanceof NodeOperationError;
	if (!isOurs || imports.length === 0) return error;
	const names = imports.map(({ id, status }) => `${id} (${status})`).join(', ');
	const rest = unsent > 0 ? ` Rows that were not sent: ${unsent}.` : '';
	const text = `Started before this error: ${names}.${rest}`;
	error.description = [error.description, text].filter((part) => part).join(' ');
	return error;
}
