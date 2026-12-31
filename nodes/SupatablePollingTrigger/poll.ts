import type { IPollFunctions } from 'n8n-workflow';
import type { Row, RowQuery } from '../Supatable/generated/contract';
import { RowStatusValues } from '../Supatable/generated/contract';
import { apiRequestAll, checkCancelled } from '../Supatable/transport';
import type { Settings } from './settings';
import { readSettings } from './settings';
import type { State } from './state';
import { nextState, startState, storedState, windowStart } from './state';

const SAMPLE_ROWS = 50;

/**
 * In-memory state of each trigger until a poll returns rows and n8n saves static data. n8n does not
 * persist static data when `poll()` returns null (at activation and on empty polls), so we keep and
 * advance the state here until `saved` is persisted. A restart before that finds a new start.
 */
const starts = new Map<string, State>();

const rowPages = (
	ctx: IPollFunctions,
	{ path, qs }: Settings,
	query: RowQuery,
	limit?: number,
): AsyncGenerator<Row[]> =>
	apiRequestAll<Row>(ctx, { method: 'POST', path, qs, body: query }, limit);

/** The first page that has rows. */
async function firstPage(pages: AsyncGenerator<Row[]>): Promise<Row[]> {
	for await (const page of pages) return page;
	return [];
}

/** Every row that matches and changed since a moment before `last`. */
async function rowsSince(ctx: IPollFunctions, settings: Settings, last: number): Promise<Row[]> {
	const since = new Date(windowStart(last)).toISOString();
	const rows: Row[] = [];
	for await (const page of rowPages(ctx, settings, { ...settings.query, updated_since: since })) {
		checkCancelled(ctx);
		for (const row of page) rows.push(row);
	}
	return rows;
}

/** The newest change of the whole table, whatever the filter says, and 0 for an empty table. */
async function newestChange(ctx: IPollFunctions, settings: Settings): Promise<number> {
	const query: RowQuery = {
		statuses: [...RowStatusValues],
		sort: [{ field: 'updated_at', direction: 'desc' }],
	};
	const [row] = await firstPage(rowPages(ctx, settings, query, 1));
	return row ? Date.parse(row.updated_at) : 0;
}

/** For a run by hand: the newest rows, without a look at the state or a change of it. */
export async function sampleRows(ctx: IPollFunctions): Promise<Row[]> {
	checkCancelled(ctx);
	const settings = readSettings(ctx);
	const field = settings.watch === 'created' ? 'created_at' : 'updated_at';
	const query: RowQuery = { ...settings.query, sort: [{ field, direction: 'desc' }] };
	const limit = settings.limit === Infinity ? SAMPLE_ROWS : settings.limit;
	const rows: Row[] = [];
	for await (const page of rowPages(ctx, settings, query, limit)) {
		checkCancelled(ctx);
		for (const row of page) rows.push(row);
	}
	return rows;
}

/**
 * The rows since the last poll. The first poll only finds the start and gives nothing. The state is
 * written at the very end, so after an error the next poll reads the same time again.
 */
export async function changedRows(ctx: IPollFunctions): Promise<Row[]> {
	checkCancelled(ctx);
	const settings = readSettings(ctx);
	const { source, watch, limit } = settings;
	const data = ctx.getWorkflowStaticData('node');
	const trigger = `${ctx.getWorkflow().id} ${ctx.getNode().id}`;
	const saved = storedState(data, source);
	if (saved) starts.delete(trigger);
	const stored = saved ?? storedState(starts.get(trigger) ?? {}, source);
	if (!stored) {
		const last = await newestChange(ctx, settings);
		const known = await rowsSince(ctx, settings, last);
		const start = startState(source, watch, last, known);
		starts.set(trigger, start);
		Object.assign(data, start);
		return [];
	}
	const rows = await rowsSince(ctx, settings, stored.last);
	const { fresh, state } = nextState(stored, watch, rows, limit);
	if (!saved) starts.set(trigger, state);
	Object.assign(data, state);
	return fresh;
}
