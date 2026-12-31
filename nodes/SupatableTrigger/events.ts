import type { IDataObject, IWebhookFunctions } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { choiceOf } from '../Supatable/descriptions/choice';
import type { Row, RowEvent, Run, RunEvent } from '../Supatable/generated/contract';
import { isGone } from '../Supatable/helpers/errors';
import { apiPath, apiRequest, apiRequestAll, WaitClock } from '../Supatable/transport';

type AnyEvent = { id: string; type: string; timestamp: string };

/** Supatable waits 10 seconds for the webhook answer, so the whole read gets at most 8 seconds. */
const READ_BUDGET_MS = 8_000;
/** Short retry cap so transient errors do not wait for long Retry-After pauses inside the webhook. */
const MAX_RETRY_PAUSE_MS = 2_000;

export const isRowEvent = (event: AnyEvent): event is RowEvent => event.type.startsWith('row.');
export const isRunEvent = (event: AnyEvent): event is RunEvent => event.type.startsWith('run.');

/** One entry for each row. Only event and row together name one change. */
export const rowsOf = ({ id, type, data }: RowEvent): IDataObject[] =>
	data.rows.map((row) => ({
		event_id: id,
		type,
		table_id: data.table_id,
		branch_id: data.branch_id,
		...row,
	}));

/**
 * Throwing here lets n8n answer 500 and show a failed execution with the reason, so Supatable sends
 * the event again for about 65 hours. The IDs stay in the message.
 */
function failedRead(ctx: IWebhookFunctions, what: string, ids: string[], error: unknown) {
	const { message, description } = error as NodeApiError;
	const reason = `${message.replace(/\.+$/, '')}. ${description ?? ''}`.trimEnd();
	return new NodeOperationError(ctx.getNode(), `${what} of an event could not be read`, {
		description: `${reason} n8n answered 500, so Supatable will send the event again for about 65 hours. It was for ${ids.join(', ')}.`,
	});
}

async function readRows(ctx: IWebhookFunctions, { data }: RowEvent): Promise<Map<string, Row>> {
	const ids = [...new Set(data.rows.map((row) => row.row_id))];
	const fieldKey = choiceOf(
		ctx.getNode(),
		'Field Keys',
		ctx.getNodeParameter('options.fieldKey', 'name'),
		['id', 'name'] as const,
	);
	const request = {
		method: 'POST' as const,
		path: apiPath`/tables/${data.table_id}/rows/query`,
		qs: {
			branch_id: data.branch_id,
			field_key: fieldKey,
		},
		body: { row_ids: ids },
		clock: new WaitClock(READ_BUDGET_MS),
		maxPauseMs: MAX_RETRY_PAUSE_MS,
	};
	const rows = new Map<string, Row>();
	try {
		// One request. Only very large rows need another page, and without it they would look deleted.
		for await (const page of apiRequestAll<Row>(ctx, request, ids.length)) {
			for (const row of page) rows.set(row.id, row);
		}
	} catch (error) {
		if (!isGone(error)) throw failedRead(ctx, 'The rows', ids, error);
		ctx.logger.info(
			`Supatable has no table ${data.table_id} or branch ${data.branch_id} any more, so only the event is given`,
		);
		return new Map();
	}
	return rows;
}

/** The same entries with the values as they are now. A row that is gone keeps its IDs and has no `row`. */
export async function rowsWithValues(
	ctx: IWebhookFunctions,
	event: RowEvent,
): Promise<IDataObject[]> {
	const rows = await readRows(ctx, event);
	return rowsOf(event).map((entry) => {
		const row = rows.get(entry.row_id as string);
		return row ? { ...entry, row } : entry;
	});
}

/** The run as it is now, which can be further than the event. A run that is gone keeps what the event says. */
export async function runOf(ctx: IWebhookFunctions, event: RunEvent): Promise<IDataObject> {
	const { run_id: id, ...rest } = event.data;
	const about = { event_id: event.id, type: event.type, occurred_at: event.timestamp };
	try {
		const run = await apiRequest<Run>(ctx, {
			method: 'GET',
			path: apiPath`/runs/${id}`,
			clock: new WaitClock(READ_BUDGET_MS),
			maxPauseMs: MAX_RETRY_PAUSE_MS,
		});
		return { ...run, ...about };
	} catch (error) {
		if (!isGone(error)) throw failedRead(ctx, 'The run', [id], error);
		ctx.logger.info(`Supatable has no run ${id} any more, so only its event is given`);
		return { id, ...rest, ...about };
	}
}
