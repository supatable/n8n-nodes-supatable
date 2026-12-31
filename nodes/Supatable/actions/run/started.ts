import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import type { Run } from '../../generated/contract';

const REASON_ADVICE = new Map<string, string>([
	[
		'quota_exceeded',
		'Operations or credits are used up: status_message says which and when new ones come.',
	],
	['run_timeout', 'The Run timeout was reached: resume at once.'],
	[
		'row_limit_reached',
		'The plan has no room for more rows: delete rows or change the plan before you resume.',
	],
]);

function formatUtcMinute(iso: string): string {
	const time = Date.parse(iso);
	return Number.isNaN(time)
		? iso
		: `${new Date(time).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

const pausedLabel = ({ id, status_reason: reason, pause_expires_at: expiresAt }: Run): string => {
	const details = [
		...(reason ? [reason] : []),
		...(expiresAt ? [`resumable until ${formatUtcMinute(expiresAt)}`] : []),
	];
	return details.length > 0 ? `${id} (${details.join(', ')})` : id;
};

/** A paused run waits for a person, so nobody should wait for its end. */
export function hintAtPause(ctx: IExecuteFunctions, runs: readonly Run[]): void {
	const paused = new Map(runs.flatMap((run) => (run.status === 'paused' ? [[run.id, run]] : [])));
	if (paused.size === 0) return;
	const items = [...paused.values()];
	const target = items.length === 1 ? 'it' : 'them';
	const reasons = new Set(items.flatMap(({ status_reason: reason }) => (reason ? [reason] : [])));
	const advice = [...reasons].flatMap((reason) => {
		const text = REASON_ADVICE.get(reason);
		return text ? [text] : [];
	});
	ctx.addExecutionHints({
		message: [
			`Paused: ${items.map(pausedLabel).join(', ')}.`,
			`Let ${target} go on with Run: Resume, or end ${target} with Run: Cancel.`,
			...advice,
		].join(' '),
		location: 'outputPane',
		type: 'warning',
	});
}

const TIMEOUT_ADVICE = {
	withRows:
		'Open the run in Supatable and select Resume, and it goes on with the rows that are left. Or start a new one with Run: Start on the rows that still have no value. Run: Retry with All Rows runs and pays every row again.',
	withoutRows:
		'Open the run in Supatable and select Resume, or start the enrichment again with Run: Start and No Rows.',
};

const timeoutMessage = (ids: string, advice: string): string =>
	`Failed at the Run timeout: ${ids}. Run: Resume takes only paused runs. ${advice} In the settings of the enrichment in Supatable you can set a longer Run timeout, or let the run pause there, so that Run: Resume can go on with it.`;

/** Such a run looks like one with broken rows, but it only had too little time. */
export function hintAtTimeout(ctx: IExecuteFunctions, runs: readonly Run[]): void {
	const stopped = [
		...new Map(
			runs
				.filter(
					({ status, status_reason: reason }) => status === 'failed' && reason === 'run_timeout',
				)
				.map((run) => [run.id, run]),
		).values(),
	];
	const groups: [readonly Run[], string][] = [
		[stopped.filter(({ rows_total: total }) => total !== null), TIMEOUT_ADVICE.withRows],
		[stopped.filter(({ rows_total: total }) => total === null), TIMEOUT_ADVICE.withoutRows],
	];
	for (const [group, advice] of groups) {
		if (group.length === 0) continue;
		const ids = group.map(({ id }) => id).join(', ');
		ctx.addExecutionHints({
			message: timeoutMessage(ids, advice),
			location: 'outputPane',
			type: 'warning',
		});
	}
}

/** Tells how to go on, because the step ends before its runs do. */
export function hintAtEnd(ctx: IExecuteFunctions, runs: readonly Run[]): void {
	hintAtPause(ctx, runs);
	const going = runs.filter(({ status }) => status !== 'paused');
	const pauses = going.flatMap(({ poll_after_seconds: seconds }) => seconds ?? []);
	if (pauses.length === 0) return;
	const seconds = Math.max(...pauses);
	const what = pauses.length === 1 ? 'The run goes on' : `${pauses.length} runs go on`;
	ctx.addExecutionHints({
		message: `${what} after this step. To continue at the end, start a workflow with the Supatable Trigger and its Run events. Or wait ${seconds} seconds (poll_after_seconds) and read the run with Run: Get, until poll_after_seconds is empty or the status is paused.`,
		location: 'outputPane',
		type: 'info',
	});
}

/** Names the runs that an error would hide, so that nobody starts and pays them again. */
export function withStarted(error: unknown, runs: readonly IDataObject[]): unknown {
	const isOurs = error instanceof NodeApiError || error instanceof NodeOperationError;
	if (!isOurs || runs.length === 0) return error;
	const ids = runs.map(({ id }) => String(id)).join(', ');
	const text = `Started before this error, and still going on: ${ids}.`;
	error.description = [error.description, text].filter((part) => part).join(' ');
	return error;
}
