import type { INode } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { choiceOf } from './choice';

export type Place = 'workbook' | 'table' | 'view';

const CONSOLE = 'https://[a-z0-9-]+\\.app\\.supatable\\.co/t/[^/?#\\s]+/configs/';
/** Long enough to leave out `/configs/new`, which is the page for a new table. */
const TABLE_ID = '[\\w-]{4,}';
const END = '(?:[&#]\\S*)?\\s*$';

const inQuery = (name: string) =>
	`^\\s*${CONSOLE}${TABLE_ID}(?:/[^?#\\s]*)?\\?(?:[^#\\s]*&)?${name}=([\\w-]+)${END}`;

/** Addresses of the console, each with one group for the ID. */
export const ADDRESSES: Record<Place, string> = {
	table: `^\\s*${CONSOLE}(${TABLE_ID})(?:[/?#]\\S*)?\\s*$`,
	workbook: inQuery('workbook'),
	view: inQuery('view'),
};

export const EXAMPLES: Record<Place, string> = {
	table: 'https://eu.app.supatable.co/t/northwind/configs/cfg_m5x1k8q20001/items',
	workbook:
		'https://eu.app.supatable.co/t/northwind/configs/cfg_m5x1k8q20001/items?workbook=wbk_m5x1j0z10009',
	view: 'https://eu.app.supatable.co/t/northwind/configs/cfg_m5x1k8q20001/items?view=5b0c3f3e-6a0e-4f0b-9f57-0b7f6f1f2a11',
};

export const ADDRESS_HELP: Record<Place, string> = {
	table: 'Open the table in Supatable and copy the address of the page',
	workbook:
		'Open a table from its workbook in Supatable and copy the address. It contains "workbook=".',
	view: 'Open the view in Supatable and copy the address. It contains "view=".',
};

export const ID_FORM = '^\\s*[\\w-]+\\s*$';

type Locator = { mode?: unknown; value?: unknown };

const partsOf = (given: unknown): Locator =>
	typeof given === 'object' && given !== null ? (given as Locator) : { mode: 'id', value: given };

/**
 * The ID a locator stands for, undefined when it is empty. It reads the address itself, so that a
 * locator inside a collection and one from an expression follow the same rule and name their item.
 */
export function idFrom(
	node: INode,
	place: Place,
	given: unknown,
	itemIndex?: number,
): string | undefined {
	const { mode, value } = partsOf(given);
	const text = String(value ?? '').trim();
	if (text === '') return undefined;
	const chosenMode =
		mode === undefined
			? 'id'
			: choiceOf(node, 'Locator Mode', mode, ['id', 'list', 'url'] as const, { itemIndex });
	const isAddress = chosenMode === 'url';
	const id = isAddress
		? new RegExp(ADDRESSES[place]).exec(text)?.[1]
		: new RegExp(ID_FORM).exec(text)?.[0];
	if (id) return id;
	const message = isAddress
		? `This is not the address of a ${place} in Supatable`
		: `This is not the ID of a ${place}`;
	const description = isAddress
		? ADDRESS_HELP[place]
		: 'An ID has only letters, digits, "-" and "_". For an address choose "By URL".';
	throw new NodeOperationError(node, message, { description, itemIndex });
}
