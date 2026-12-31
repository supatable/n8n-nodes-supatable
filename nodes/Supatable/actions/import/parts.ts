import type { IDataObject } from 'n8n-workflow';
import type { ImportCreate, ImportRowInput, Limits } from '../../generated/contract';

export type Waiting = { isWaiting: boolean; maxSeconds: number };

/** What the rows of one import share. */
export type ImportTarget = { path: string; qs: IDataObject; body: Omit<ImportCreate, 'rows'> };
export type ImportEntry = {
	itemIndex: number;
	row: ImportRowInput;
	target: ImportTarget;
	waiting: Waiting;
	requestKey?: string;
};

/** One import: a target and waiting choice with as many rows as one request can have. */
export type ImportPart = {
	target: ImportTarget;
	waiting: Waiting;
	rows: ImportRowInput[];
	itemIndexes: number[];
	fixedKey?: string;
};

type Sizes = Pick<Limits, 'rows_per_import' | 'request_bytes'>;

/** What the contract allows in one request. The limits leave it out while imports are not open. */
const MOST_ROWS = 10_000;

const bytesOf = (value: unknown): number =>
	new TextEncoder().encode(JSON.stringify(value)).byteLength;

export function importGroups(entries: readonly ImportEntry[]): ImportEntry[][] {
	const groups = new Map<string, ImportEntry[]>();
	for (const entry of entries) {
		const name = JSON.stringify([entry.target, entry.waiting, entry.requestKey]);
		const known = groups.get(name);
		if (known) known.push(entry);
		else groups.set(name, [entry]);
	}
	return [...groups.values()];
}

/** Own keys that two or more groups with different settings share. */
export function sharedImportKeys(groups: readonly ImportEntry[][]): Set<string> {
	const counts = new Map<string, number>();
	for (const [first] of groups) {
		if (first?.requestKey !== undefined) {
			counts.set(first.requestKey, (counts.get(first.requestKey) ?? 0) + 1);
		}
	}
	return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([key]) => key));
}

/** A row that is too large on its own still gets a part, so that the API says what is wrong with it. */
export function cutGroup(entries: readonly ImportEntry[], sizes: Sizes): ImportPart[] {
	const { target, waiting } = entries[0];
	const { rows_per_import: most = MOST_ROWS, request_bytes: mostBytes } = sizes;
	const empty = bytesOf({ ...target.body, rows: [] });
	const parts: ImportPart[] = [];
	let bytes = Infinity;
	for (const { itemIndex, row } of entries) {
		const size = bytesOf(row);
		const last = parts.at(-1);
		// One more for the comma between two rows.
		if (last && last.rows.length < most && bytes + 1 + size <= mostBytes) {
			last.rows.push(row);
			last.itemIndexes.push(itemIndex);
			bytes += 1 + size;
		} else {
			parts.push({ target, waiting, rows: [row], itemIndexes: [itemIndex] });
			bytes = empty + size;
		}
	}
	return parts;
}

/** The imports for these rows. The order of the rows with the same settings is kept. */
export const partsOf = (entries: readonly ImportEntry[], sizes: Sizes): ImportPart[] =>
	importGroups(entries).flatMap((group) => cutGroup(group, sizes));
