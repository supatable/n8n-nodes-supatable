import type { IDataObject } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import {
	nextState,
	type SeenRow,
	type State,
	startState,
	storedState,
	type Watch,
	windowStart,
} from '../../../nodes/SupatablePollingTrigger/state';

const MINUTE = 60_000;
const START = Date.parse('2026-12-24T09:00:00.000Z');

const row = (id: string, created: number, updated = created): SeenRow => ({
	id,
	created_at: new Date(START + created * MINUTE).toISOString(),
	updated_at: new Date(START + updated * MINUTE).toISOString(),
});
const start = (watch: Watch, rows: SeenRow[] = []) => startState('t', watch, START, rows);
const idsOf = (rows: SeenRow[]) => rows.map(({ id }) => id);

/** A table that answers as the API does, polled again and again. */
class Table {
	readonly rows = new Map<string, SeenRow>();
	given: SeenRow[] = [];
	largest = 0;

	constructor(
		readonly watch: Watch,
		public state: State = start(watch),
	) {}

	put(...rows: SeenRow[]): void {
		for (const item of rows) this.rows.set(item.id, item);
	}

	poll(limit = Infinity): string[] {
		const since = windowStart(this.state.last);
		const found = [...this.rows.values()]
			.filter((item) => Date.parse(item.updated_at) >= since)
			.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
		const { fresh, state } = nextState(this.state, this.watch, found, limit);
		// n8n stores the state as JSON.
		this.state = JSON.parse(JSON.stringify(state)) as State;
		this.given = this.given.concat(fresh);
		this.largest = Math.max(this.largest, Object.keys(state.seen).length);
		return idsOf(fresh);
	}
}

const versionsOf = (rows: Iterable<SeenRow>) =>
	[...rows].map(({ id, updated_at: time }) => `${id} ${time}`);

/** The same numbers on every run. */
function numbers(seed: number) {
	let value = seed;
	return (below: number) => {
		value = (value * 48_271) % 2_147_483_647;
		return value % below;
	};
}

describe('new and updated rows', () => {
	it('gives each change once, oldest first', () => {
		const table = new Table('updated');
		table.put(row('b', 2), row('a', 1), row('old', -900, 3));
		expect(table.poll()).toEqual(['a', 'b', 'old']);
		expect(table.poll()).toEqual([]);
		table.put(row('a', 1, 4));
		expect(table.poll()).toEqual(['a']);
		expect(table.poll()).toEqual([]);
	});

	it('finds a row that was saved late, inside the overlap', () => {
		const table = new Table('updated');
		table.put(row('a', 10));
		expect(table.poll()).toEqual(['a']);
		table.put(row('late', 6), row('too-late', 4));
		expect(table.poll()).toEqual(['late']);
	});

	it('knows the rows of the overlap from the first poll', () => {
		const known = [row('known', -2), row('same-time', 0), row('after', 1)];
		const table = new Table('updated', start('updated', known));
		table.put(...known, row('late', -1));
		expect(table.poll()).toEqual(['late', 'after']);
	});
});

describe('new rows', () => {
	it('ignores later changes, inside the overlap and after it', () => {
		const table = new Table('created');
		table.put(row('a', 1));
		expect(table.poll()).toEqual(['a']);
		table.put(row('a', 1, 2));
		expect(table.poll()).toEqual([]);
		table.put(row('a', 1, 60), row('old', -900, 60));
		expect(table.poll()).toEqual([]);
		table.put(row('b', 61));
		expect(table.poll()).toEqual(['b']);
	});

	it('finds a row that was changed long after its creation, before the first look at it', () => {
		const table = new Table('created');
		table.put(row('a', 1, 50), row('b', 58));
		expect(table.poll()).toEqual(['a', 'b']);
		expect(table.poll()).toEqual([]);
	});

	it('finds a row in the next poll that slipped through while the pages were read', () => {
		const table = new Table('created');
		table.put(row('b', 58));
		expect(table.poll()).toEqual(['b']);
		table.put(row('slipped', 1, 59));
		expect(table.poll()).toEqual(['slipped']);
		expect(table.poll()).toEqual([]);
	});

	it('keeps rows that wait because of the limit when two slipped rows arrive together', () => {
		const table = new Table('created');
		table.put(row('b', 58));
		expect(table.poll(1)).toEqual(['b']);
		table.put(row('a', 1, 59), row('c', 2, 59));
		expect(table.poll(1)).toEqual(['a']);
		expect(table.poll(1)).toEqual(['c']);
		expect(table.poll(1)).toEqual([]);
	});

	it('takes every row of a table that was empty', () => {
		const table = new Table('created', startState('t', 'created', 0, []));
		table.put(row('a', 1), row('b', 2));
		expect(table.poll()).toEqual(['a', 'b']);
		expect(table.poll()).toEqual([]);
	});
});

describe.each(['created', 'updated'] as const)('over the limit, %s', (watch) => {
	it('goes on with the rest in the next poll', () => {
		const table = new Table(watch);
		table.put(row('a', 1, 30), row('b', 10, 20), row('c', 15), row('d', 40), row('e', 40));
		const polls = [table.poll(2), table.poll(2), table.poll(2), table.poll(2)];
		expect(polls.map(({ length }) => length)).toEqual([2, 2, 1, 0]);
		expect(polls.flat().sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
	});

	it('drains many rows with one time', () => {
		const table = new Table(watch);
		table.put(...Array.from({ length: 25 }, (_, n) => row(`r${n}`, 5)));
		const polls = Array.from({ length: 4 }, () => table.poll(10));
		expect(polls.map(({ length }) => length)).toEqual([10, 10, 5, 0]);
		expect(new Set(polls.flat()).size).toBe(25);
	});
});

describe.each([1, 7, 42, 1234])('hundreds of random changes, seed %i', (seed) => {
	it.each(['created', 'updated'] as const)('%s: nothing twice and nothing lost', (watch) => {
		const random = numbers(seed);
		const table = new Table(watch);
		const limits = [Infinity, 1, 3, 8];
		let count = 0;
		for (let time = 1; time < 1_500; time += 1) {
			const added = Array.from({ length: random(3) }, () => row(`r${(count += 1)}`, time));
			table.put(...added);
			const changed = [...table.rows.values()][random(Math.max(1, table.rows.size))];
			if (changed) table.put({ ...changed, updated_at: row('', time).updated_at });
			if (random(9) === 0) table.poll(limits[random(limits.length)]);
		}
		for (let polls = 0; polls < 3; polls += 1) table.poll();
		if (watch === 'created') {
			expect(idsOf(table.given).sort()).toEqual([...table.rows.keys()].sort());
			return;
		}
		const versions = versionsOf(table.given);
		expect(new Set(versions).size).toBe(versions.length);
		expect(versions).toEqual(expect.arrayContaining(versionsOf(table.rows.values())));
	});
});

describe('the state', () => {
	it.each(['created', 'updated'] as const)('stays small after 100 polls, %s', (watch) => {
		const table = new Table(watch);
		for (let poll = 1; poll <= 100; poll += 1) {
			table.put(...Array.from({ length: 20 }, (_, n) => row(`r${poll}-${n}`, poll * 2)));
			expect(table.poll()).toHaveLength(20);
		}
		expect(table.given).toHaveLength(2_000);
		expect(table.largest).toBeLessThanOrEqual(80);
	});

	it('takes a very large poll', () => {
		const at = new Date(START + MINUTE).toISOString();
		const rows: SeenRow[] = Array.from({ length: 200_000 }, (_, n) => ({
			id: `r${n}`,
			created_at: at,
			updated_at: at,
		}));
		const first = nextState(start('updated'), 'updated', rows, Infinity);
		expect(first.fresh).toHaveLength(200_000);
		const second = nextState(first.state, 'updated', rows, Infinity);
		expect(second.fresh).toEqual([]);
	});

	it('counts only for its own source', () => {
		const data = start('created', [row('a', 0)]) as unknown as IDataObject;
		expect(storedState(data, 't')).toEqual(data);
		expect(storedState(data, 'other')).toBeUndefined();
		expect(storedState({}, 't')).toBeUndefined();
	});
});
