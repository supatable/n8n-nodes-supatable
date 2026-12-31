import type { IDataObject } from 'n8n-workflow';
import type { Row } from '../Supatable/generated/contract';

export type Watch = 'created' | 'updated';

export type SeenRow = Pick<Row, 'id' | 'created_at' | 'updated_at'>;

/**
 * What stays between two polls. All times are milliseconds and come from the API, so the clock of
 * the n8n server never matters.
 */
export type State = {
	source: string;
	/** The newest change that was read. */
	last: number;
	/** Rows with an earlier time are never new again, so `seen` holds nothing before it. */
	from: number;
	/** The time of each row that was given out, by its ID. */
	seen: Record<string, number>;
};

/** A change becomes visible when it is saved, slightly after its `updated_at`. */
const OVERLAP = 5 * 60_000;

export const windowStart = (last: number): number => Math.max(0, last - OVERLAP);

const timeOf = (watch: Watch, row: SeenRow): number =>
	Date.parse(watch === 'created' ? row.created_at : row.updated_at);

const newest = (rows: SeenRow[]): number =>
	rows.reduce((time, row) => Math.max(time, Date.parse(row.updated_at)), 0);

const keep = (from: number, entries: Array<[string, number]>): Record<string, number> =>
	Object.fromEntries(entries.filter(([, time]) => time >= from));

/** The state of a source without one, undefined when another table, branch or kind was watched. */
export function storedState(data: IDataObject, source: string): State | undefined {
	const { last, from, seen } = data;
	if (data.source !== source || typeof last !== 'number' || typeof from !== 'number') return;
	return { source, last, from, seen: { ...(seen as State['seen']) } };
}

/** Rows up to the newest change of the table count as known. `rows` are those of the overlap. */
export function startState(source: string, watch: Watch, last: number, rows: SeenRow[]): State {
	const from = windowStart(last);
	const known = rows
		.map((row): [string, number] => [row.id, timeOf(watch, row)])
		.filter(([, time]) => time <= last);
	return { source, last, from, seen: keep(from, known) };
}

/**
 * Takes all rows that changed since `windowStart(state.last)`, and gives the new ones, oldest first,
 * with the state after them. Rows over the limit stay for the next poll.
 *
 * New rows are told by their creation. `from` stays one poll behind for them, because a row that is
 * changed while the pages are read can be missed, and then has an old creation and a new change.
 */
export function nextState<T extends SeenRow>(
	state: State,
	watch: Watch,
	rows: T[],
	limit: number,
): { fresh: T[]; state: State } {
	const found = rows
		.map((row) => ({ row, time: timeOf(watch, row) }))
		.filter(({ row, time }) => time >= state.from && state.seen[row.id] !== time)
		.sort((a, b) => a.time - b.time);
	const given = found.slice(0, limit);
	const cut = given.length < found.length ? given[given.length - 1] : undefined;
	const reached = cut ? cut.time : newest(rows);
	const last = Math.max(state.last, reached);
	const from =
		watch === 'created' ? (cut ? state.from : windowStart(state.last)) : windowStart(last);
	const times = given.map(({ row, time }): [string, number] => [row.id, time]);
	const seen = keep(from, Object.entries(state.seen).concat(times));
	return { fresh: given.map(({ row }) => row), state: { source: state.source, last, from, seen } };
}
