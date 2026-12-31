import { describe, expect, it } from 'vitest';
import type { ImportEntry, Waiting } from '../../../nodes/Supatable/actions/import/parts';
import { partsOf } from '../../../nodes/Supatable/actions/import/parts';

const target = { path: '/tables/cfg_1/imports', qs: {}, body: {} };
const noWait: Waiting = { isWaiting: false, maxSeconds: 0 };
const entry = (itemIndex: number, text = 'a', to = target, waiting = noWait): ImportEntry => ({
	itemIndex,
	row: { fields: { Company: text } },
	target: to,
	waiting,
});

const sizes = { rows_per_import: 3, request_bytes: 10_000 };
const itemsOf = (parts: ReturnType<typeof partsOf>) => parts.map((part) => part.itemIndexes);
const bytesOf = ({ target: { body }, rows }: ReturnType<typeof partsOf>[number]) =>
	Buffer.byteLength(JSON.stringify({ ...body, rows }));

/** The API leaves the number out while imports are not open, and the rows still go in one request. */
it('puts the rows into one import when the limits do not say how many it takes', () => {
	const entries = Array.from({ length: 5 }, (_, at) => entry(at));
	expect(partsOf(entries, { request_bytes: 10_000 })).toHaveLength(1);
});

describe('the imports of a step', () => {
	it('have as many rows as the plan allows, in the order of the items', () => {
		const entries = Array.from({ length: 7 }, (_, index) => entry(index));
		expect(itemsOf(partsOf(entries, sizes))).toEqual([[0, 1, 2], [3, 4, 5], [6]]);
	});

	it('never have more bytes than a request can have, and use what there is', () => {
		const entries = Array.from({ length: 9 }, (_, index) => entry(index, 'ü'.repeat(index + 1)));
		const two = bytesOf(partsOf(entries.slice(0, 2), sizes)[0]!);
		const small = partsOf(entries, { rows_per_import: 100, request_bytes: two });
		expect(itemsOf(small)[0]).toEqual([0, 1]);
		const less = partsOf(entries, { rows_per_import: 100, request_bytes: two - 1 });
		expect(itemsOf(less)[0]).toEqual([0]);
		expect(small.flatMap(({ itemIndexes }) => itemIndexes)).toEqual(
			entries.map(({ itemIndex }) => itemIndex),
		);
		const within = small.filter(({ rows }) => rows.length > 1);
		expect(within.every((part) => bytesOf(part) <= two)).toBe(true);
	});

	it('send a row that is too large on its own, so that the API names it', () => {
		const entries = [entry(0), entry(1, 'x'.repeat(500)), entry(2)];
		const parts = partsOf(entries, { rows_per_import: 100, request_bytes: 100 });
		expect(itemsOf(parts)).toEqual([[0], [1], [2]]);
	});

	it('never mix rows of two targets', () => {
		const other = { ...target, qs: { branch_id: 'brn_2' } };
		const entries = [entry(0), entry(1, 'a', other), entry(2)];
		const parts = partsOf(entries, sizes);
		expect(itemsOf(parts)).toEqual([[0, 2], [1]]);
		expect(parts.map((part) => part.target)).toEqual([target, other]);
	});

	it('never mix rows with different waiting settings', () => {
		const wait: Waiting = { isWaiting: true, maxSeconds: 300 };
		const entries = [entry(0, 'a', target, noWait), entry(1, 'b', target, wait)];
		const parts = partsOf(entries, sizes);
		expect(itemsOf(parts)).toEqual([[0], [1]]);
		expect(parts.map((part) => part.waiting)).toEqual([noWait, wait]);
	});
});
