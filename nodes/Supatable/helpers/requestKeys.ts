import { createHash } from 'crypto';
import type { IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { optionTextOf } from '../descriptions/read';

export const MAX_REQUEST_KEY = 255;
export const CHUNK_SUFFIX = '~supatable-chunk-';
export const RETRY_SUFFIX = '~supatable-retry-';
const RESERVED_ENDING = /~supatable-(?:chunk-\d+|retry-[0-9a-f]+)$/;

/** Reads an own Request Key from Options, refusing blank, overlong or reserved values. */
export function readRequestKey(ctx: IExecuteFunctions, itemIndex: number): string | undefined {
	const key = optionTextOf(ctx, itemIndex, {
		name: 'requestKey',
		label: 'Request Key',
		hint: 'Give it a unique value, or remove Request Key from the options.',
	});
	if (key === undefined) return undefined;
	if (key.length > MAX_REQUEST_KEY) {
		throw new NodeOperationError(
			ctx.getNode(),
			`Request Key is longer than ${MAX_REQUEST_KEY} characters`,
			{
				description: 'Use a shorter value, such as the ID of an order or event.',
				itemIndex,
			},
		);
	}
	if (RESERVED_ENDING.test(key)) {
		throw new NodeOperationError(ctx.getNode(), 'Request Key uses a reserved ending', {
			description: `The node adds "${CHUNK_SUFFIX}<number>" or "${RETRY_SUFFIX}<hash>" when it splits or repeats the work. Use another value.`,
			itemIndex,
		});
	}
	return key;
}

const digestOf = (value: unknown): string =>
	createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Deterministic key for the rows that are left after others were refused, at most 255 chars. */
export function recoveryKey(base: string, rows: readonly unknown[]): string {
	const key = `${base}${RETRY_SUFFIX}${digestOf(rows).slice(0, 16)}`;
	return key.length <= MAX_REQUEST_KEY ? key : `supatable-retry-${digestOf([base, rows])}`;
}

export type KeyKind = 'run' | 'import' | 'request';

const SPLITS: Record<KeyKind, string> = {
	run: 'A run over the row limit adds',
	import: 'An import split into several parts adds',
	request: 'Rows that need several requests add',
};

/** Key for one chunk of a group with an own key. Further chunks get a reserved suffix. */
export function chunkKey(
	ctx: IExecuteFunctions,
	itemIndex: number,
	own: string,
	chunkIndex: number,
	kind: KeyKind = 'run',
): string {
	if (chunkIndex === 0) return own;
	const key = `${own}${CHUNK_SUFFIX}${chunkIndex + 1}`;
	if (key.length <= MAX_REQUEST_KEY) return key;
	throw new NodeOperationError(
		ctx.getNode(),
		`Request Key is too long to split into several ${kind}s`,
		{
			description: `${SPLITS[kind]} "${CHUNK_SUFFIX}<number>" to the key, and the whole key can be at most ${MAX_REQUEST_KEY} characters. Use a shorter Request Key.`,
			itemIndex,
		},
	);
}

/** Error when distinct groups share one own key. */
export function sharedKeyError(
	ctx: IExecuteFunctions,
	key: string,
	itemIndex: number,
	kind: KeyKind = 'run',
): NodeOperationError {
	return new NodeOperationError(ctx.getNode(), `Several ${kind}s share the same Request Key`, {
		description: `Request Key "${key}" is used by items with different settings. One key belongs to one ${kind}, so give each group of settings a key of its own, or use the same settings for all items.`,
		itemIndex,
	});
}
