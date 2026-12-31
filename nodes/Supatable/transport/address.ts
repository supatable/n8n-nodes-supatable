import type { IDataObject, INode } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

const PATH_FORM = /^(?:\/[A-Za-z0-9._~%-]+)+$/;
const DOT_PART = /\/\.{1,2}(?:\/|$)/;
const ENCODED_SLASH = /%(?:2f|5c)/i;

/** Builds a path from a template: apiPath`/tables/${tableId}/rows`. Every value is one encoded part. */
export function apiPath(texts: TemplateStringsArray, ...values: string[]): string {
	return texts.reduce(
		(path, text, index) => `${path}${encodeURIComponent(values[index - 1] ?? '')}${text}`,
	);
}

/** An empty or odd ID would reach another operation, so it stops here. */
export function checkPath(node: INode, path: string, itemIndex?: number): void {
	if (PATH_FORM.test(path) && !DOT_PART.test(path) && !ENCODED_SLASH.test(path)) return;
	throw new NodeOperationError(node, 'An ID for this step is empty or not valid', {
		description:
			'Check that every ID in this step has a value, also when it comes from an expression.',
		itemIndex,
	});
}

/** Lists repeat the name, as the contract asks. Empty values are left out. */
export function queryText(query: IDataObject = {}): string {
	const pairs = Object.entries(query).flatMap(([name, value]) =>
		[value]
			.flat()
			.filter((item) => item !== undefined && item !== null && item !== '')
			.map((item) => `${encodeURIComponent(name)}=${encodeURIComponent(String(item))}`),
	);
	return pairs.length > 0 ? `?${pairs.join('&')}` : '';
}
