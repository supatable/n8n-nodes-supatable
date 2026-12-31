import type { INode, INodeProperties } from 'n8n-workflow';
import { NodeHelpers } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import type { Place } from '../../../nodes/Supatable/descriptions/address';
import { ADDRESSES, EXAMPLES, idFrom } from '../../../nodes/Supatable/descriptions/address';
import {
	tableLocator,
	viewLocator,
	workbookLocator,
} from '../../../nodes/Supatable/descriptions/locators';

const LOCATORS: Record<Place, INodeProperties> = {
	table: tableLocator,
	view: viewLocator,
	workbook: workbookLocator,
};
const IDS: Record<Place, string> = {
	table: 'cfg_m5x1k8q20001',
	view: '5b0c3f3e-6a0e-4f0b-9f57-0b7f6f1f2a11',
	workbook: 'wbk_m5x1j0z10009',
};
const PLACES = Object.keys(IDS) as Place[];
const node = { name: 'Supatable' } as INode;
const BASE = 'https://eu.app.supatable.co/t/northwind/configs/cfg_m5x1k8q20001';

const read = (place: Place, mode: string, value: unknown) =>
	idFrom(node, place, { __rl: true, mode, value }, 2);

/** What n8n itself says about the value before the workflow starts. */
const issuesOf = (place: Place, mode: string, value: string) =>
	NodeHelpers.getParameterIssues(
		LOCATORS[place],
		{ [LOCATORS[place].name]: { __rl: true, mode, value } },
		'',
		node,
		null,
	).parameters;

describe.each(PLACES)('the locator of a %s', (place) => {
	it('reads the example address and an ID', () => {
		expect(read(place, 'url', EXAMPLES[place])).toBe(IDS[place]);
		expect(read(place, 'id', IDS[place])).toBe(IDS[place]);
		expect(read(place, 'list', IDS[place])).toBe(IDS[place]);
		expect(idFrom(node, place, IDS[place])).toBe(IDS[place]);
	});

	it('has the same rule in n8n and in the node', () => {
		expect(issuesOf(place, 'url', EXAMPLES[place])).toBeUndefined();
		expect(issuesOf(place, 'id', IDS[place])).toBeUndefined();
		expect(issuesOf(place, 'url', 'https://example.com/')).toBeDefined();
		expect(issuesOf(place, 'id', EXAMPLES[place])).toBeDefined();
		const mode = LOCATORS[place].modes?.find(({ name }) => name === 'url');
		expect(mode?.extractValue).toEqual({ type: 'regex', regex: ADDRESSES[place] });
	});

	it('gives nothing for an empty value', () => {
		for (const value of ['', '  ', null, undefined])
			expect(read(place, 'id', value)).toBeUndefined();
		expect(idFrom(node, place, '')).toBeUndefined();
	});
});

it('finds workbook and view at any place of the query', () => {
	expect(read('view', 'url', `${BASE}/items?viewQ=1&view=v_1&a=b#c`)).toBe('v_1');
	expect(read('workbook', 'url', `${BASE}?view=v_1&workbook=wbk_1`)).toBe('wbk_1');
});

it.each<[Place, string]>([
	['view', `${BASE}/items?preview=v_1`],
	['view', `${BASE}/items#view=v_1`],
	['workbook', `${BASE}/items?workbook=`],
	['table', 'http://eu.app.supatable.co/t/northwind/configs/cfg_m5x1k8q20001'],
	['table', 'https://eu.app.supatable.co/t/northwind/setups/cfg_m5x1k8q20001'],
	['table', `https://example.com/?next=${BASE}`],
])('refuses for a %s the address %s and names the item', (place, address) => {
	expect(() => read(place, 'url', address)).toThrow(
		expect.objectContaining({
			message: `This is not the address of a ${place} in Supatable`,
			context: expect.objectContaining({ itemIndex: 2 }),
		}),
	);
});
