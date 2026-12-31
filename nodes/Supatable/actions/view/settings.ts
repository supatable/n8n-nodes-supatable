import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { choiceOf } from '../../descriptions/choice';
import { fields } from '../../descriptions/common';
import { formsFor } from '../../descriptions/filterForms';
import { locatorId, tableIdOf, textListOf } from '../../descriptions/read';
import type { RowStatus, Sort, ViewUpdate } from '../../generated/contract';
import { readSelection, readSort, sortBy, statusesProperty } from '../../helpers/filter';
import { apiPath } from '../../transport';
import { rowSearch } from '../row/descriptions';
import { idsIn } from '../run/requests';

const FILTER_FORMS = [
	{ name: 'JSON', value: 'json', description: 'A filter as the API takes it' },
	{ name: 'Rules', value: 'rules', description: 'Compare fields with values' },
];
const NO_FILTER = { name: 'All Rows', value: 'none', description: 'The view has no filter' };
const KEEP = { name: 'Keep the Filter', value: 'keep', description: 'Do not change the filter' };

const filterBy: INodeProperties = {
	displayName: 'Filter By',
	name: 'filterBy',
	type: 'options',
	options: [NO_FILTER, ...FILTER_FORMS],
	default: 'none',
	description: 'Which rows the view shows. It cannot filter by Row ID, Created At or Updated At.',
};

/** Without a choice a change of the view must not touch its filter. */
const changedFilterBy: INodeProperties = {
	...filterBy,
	options: [NO_FILTER, FILTER_FORMS[0], KEEP, FILTER_FORMS[1]],
	default: 'keep',
};

/** Filter By of a view with its parameters. */
export const viewFilterProperties = (isChange: boolean): INodeProperties[] => [
	isChange ? changedFilterBy : filterBy,
	...formsFor((form) => ({ filterBy: [form] }), 'getViewFilterFields'),
];

const texts = {
	fieldIds:
		'The fields (columns) that the view shows, in this order, up to 50. All others are hidden.',
	search:
		'Only rows with this text in one of their fields, 3 to 200 characters, and at most 198 when the text has a colon or starts with a quote or [.',
	sort: 'Up to 3 fields, or Row ID or Created At alone. A view cannot sort by Updated At. Text and URL fields are compared by their first 128 characters, then by Row ID.',
	statuses: 'Only rows with these statuses.',
};
const whenNew = {
	fieldIds: 'Without any, all fields are shown.',
	search: '',
	sort: 'Without any, the newest rows come first.',
	statuses: 'Without any, rows of every status.',
};
const whenChanged = {
	fieldIds: 'Choose at least one field; an empty list is not allowed.',
	search: 'An empty text removes the search.',
	sort: 'An empty list puts the newest rows first.',
	statuses: 'An empty list shows rows of every status.',
};

const CHOOSE =
	'Field names are not accepted; specify field IDs (use Table: Get to find IDs). Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.';

/** The parts of a view besides its name and filter, for a collection. */
export function viewSettings(isChange: boolean): INodeProperties[] {
	const more = isChange ? whenChanged : whenNew;
	const text = (name: keyof typeof texts) => [texts[name], more[name]].filter(Boolean).join(' ');
	return [
		{ ...fields, name: 'fieldIds', description: `${text('fieldIds')} ${CHOOSE}` },
		{ ...rowSearch, description: text('search') },
		sortBy('getViewSortFields', text('sort')),
		{ ...statusesProperty, description: text('statuses') },
	];
}

type ViewSettings = {
	fieldIds?: unknown;
	name?: string;
	search?: unknown;
	sort?: { rule?: Partial<Sort>[] };
	statuses?: unknown;
};

/** Everything that was set in a collection. An emptied entry stands for "none of it". */
export function readViewSettings(
	ctx: IExecuteFunctions,
	itemIndex: number,
	collection: 'additionalFields' | 'updateFields',
): ViewUpdate {
	const given = ctx.getNodeParameter(collection, itemIndex, {}) as ViewSettings;
	const { fieldIds, name, search, sort, statuses } = given;
	const chosenFields = fieldIds === undefined ? undefined : idsIn(fieldIds);
	if (collection === 'updateFields' && chosenFields?.length === 0) {
		throw new NodeOperationError(ctx.getNode(), 'Field Names or IDs cannot be empty', {
			description: 'Choose at least one field, or remove the entry.',
			itemIndex,
		});
	}
	return {
		...(name !== undefined && { name }),
		...(sort && { sort: readSort(ctx.getNode(), sort, itemIndex) ?? [] }),
		...(search !== undefined && { search: String(search ?? '').trim() || null }),
		...(statuses !== undefined && { statuses: textListOf(statuses) as RowStatus[] }),
		...(chosenFields !== undefined && { field_ids: chosenFields }),
	};
}

/** Undefined to keep the filter of the view, null to have none. */
export function readViewFilter(
	ctx: IExecuteFunctions,
	itemIndex: number,
	isChange = true,
): ViewUpdate['filter'] {
	const allowed = isChange
		? (['keep', 'none', 'rules', 'json'] as const)
		: (['none', 'rules', 'json'] as const);
	const by = choiceOf(
		ctx.getNode(),
		'Filter By',
		ctx.getNodeParameter('filterBy', itemIndex, isChange ? 'keep' : 'none'),
		allowed,
		{ itemIndex },
	);
	if (by === 'keep') return undefined;
	if (by === 'none') return null;
	const read = (name: string, fallback: unknown) =>
		ctx.getNodeParameter(name, itemIndex, fallback as object);
	return readSelection(ctx.getNode(), read, {}, itemIndex).filter;
}

export const viewsPath = (ctx: IExecuteFunctions, itemIndex: number): string =>
	apiPath`/tables/${tableIdOf(ctx, itemIndex)}/views`;

export function viewIdOf(ctx: IExecuteFunctions, itemIndex: number): string {
	const id = locatorId(ctx, 'view', itemIndex);
	if (id) return id;
	throw new NodeOperationError(ctx.getNode(), 'No view is chosen', {
		description: 'Choose a view, or check the expression that gives its ID.',
		itemIndex,
	});
}

export const ifRevision = (what: string): INodeProperties => ({
	displayName: 'Only If Revision',
	name: 'ifRevision',
	type: 'number',
	typeOptions: { minValue: 1 },
	default: 1,
	description: `${what} only when it still has this revision, which every view of this node has as "revision"`,
});

export const REVISION = {
	name: 'ifRevision',
	label: 'Only If Revision',
	source: '"revision" of the view you read before',
	min: 1,
};
