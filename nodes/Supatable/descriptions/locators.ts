import type { INodeProperties } from 'n8n-workflow';
import type { Place } from './address';
import { ADDRESS_HELP, ADDRESSES, EXAMPLES, ID_FORM } from './address';

const SEARCH: Record<Place, string> = {
	workbook: 'searchWorkbooks',
	table: 'searchTables',
	view: 'searchViews',
};

const ID_EXAMPLES: Record<Place, string> = {
	workbook: 'wbk_m5x1j0z10009',
	table: 'cfg_m5x1k8q20001',
	view: '5b0c3f3e-6a0e-4f0b-9f57-0b7f6f1f2a11',
};

type Shown = Pick<INodeProperties, 'displayName' | 'name' | 'description'> &
	Partial<INodeProperties>;

const locator = (place: Place, shown: Shown): INodeProperties => ({
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	...shown,
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			placeholder: `Select a ${place}...`,
			typeOptions: { searchListMethod: SEARCH[place], searchable: true },
		},
		{
			displayName: 'By URL',
			name: 'url',
			type: 'string',
			placeholder: `e.g. ${EXAMPLES[place]}`,
			hint: ADDRESS_HELP[place],
			validation: [
				{
					type: 'regex',
					properties: {
						regex: ADDRESSES[place],
						errorMessage: `Not the address of a ${place} in Supatable`,
					},
				},
			],
			extractValue: { type: 'regex', regex: ADDRESSES[place] },
		},
		{
			displayName: 'ID',
			name: 'id',
			type: 'string',
			placeholder: `e.g. ${ID_EXAMPLES[place]}`,
			validation: [
				{
					type: 'regex',
					properties: { regex: ID_FORM, errorMessage: `Not the ID of a ${place}` },
				},
			],
		},
	],
});

/** Read all of them with the functions of `read.ts`, which also accept an address. */
export const workbookLocator = locator('workbook', {
	displayName: 'Workbook',
	name: 'workbookId',
	description: 'The workbook that holds the tables. Use Workbook: Get Many to find IDs.',
});

export const tableLocator = locator('table', {
	displayName: 'Table',
	name: 'tableId',
	required: true,
	description: 'The table to work with. Use Table: Get Many to find IDs.',
});

/** The list has only tables that are not deleted, so a deleted one is named by its ID or address. */
export const deletedTableLocator: INodeProperties = {
	...tableLocator,
	default: { mode: 'id', value: '' },
	modes: tableLocator.modes?.filter(({ name }) => name !== 'list'),
	description:
		'The deleted table, by the ID that it had, for example from Table: Delete, or by its old address',
};

/** The table that a new field links to. */
export const linkedTableLocator: INodeProperties = {
	...tableLocator,
	displayName: 'Linked Table',
	name: 'linkTableId',
	description:
		'The table whose rows can be linked. It gets a field that shows the same links from its side.',
};

/** Its list needs `tableId` at the top level and takes the branch from `options.branchId`. */
export const viewLocator = locator('view', {
	displayName: 'View',
	name: 'viewId',
	typeOptions: { loadOptionsDependsOn: ['tableId.value', 'options.branchId'] },
	description: 'A saved view of the table. Use Table: Get (with Include Views) to find IDs.',
});
