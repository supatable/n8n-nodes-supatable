import type { ILoadOptionsFunctions, INodePropertyOptions } from 'n8n-workflow';
import { idFrom } from '../descriptions/address';
import type { Enrichment, Field, FilterOp, Table } from '../generated/contract';
import { FilterOpValues } from '../generated/contract';
import { openFields, openTable, findByIdOrName } from '../helpers/mapping';
import { apiPath, apiRequest, apiRequestAll } from '../transport';
import { uniqueNames } from './labels';

const ROW_ID_OPTION: INodePropertyOptions = { name: 'Row ID', value: 'id' };
/** The API has no other order for this value. */
const UPDATED_AT_SORT = 'Updated At (Newest First Only)';
/** Values of the system that filters and sorts know besides the fields of a table. */
const systemOptions = (updatedAt: string): INodePropertyOptions[] => [
	{ name: 'Created At', value: 'created_at' },
	{ name: updatedAt, value: 'updated_at' },
	ROW_ID_OPTION,
];

/** Without empty and not_empty, which the API takes too: every row has both times. */
const TIME_OPS: FilterOp[] = [
	'eq',
	'neq',
	'before',
	'after',
	'on_or_before',
	'on_or_after',
	'between',
];
const SYSTEM_OPS = new Map<string, readonly FilterOp[]>([
	['id', ['eq', 'neq', 'any', 'none']],
	['created_at', TIME_OPS],
	['updated_at', TIME_OPS],
]);

const OPERATOR_NAMES: Record<FilterOp, string> = {
	contains: 'Contains',
	not_contains: 'Does Not Contain',
	eq: 'Is Equal To',
	neq: 'Is Not Equal To',
	starts: 'Starts With',
	not_starts: 'Does Not Start With',
	ends: 'Ends With',
	gt: 'Is Greater Than',
	gte: 'Is Greater Than or Equal To',
	lt: 'Is Less Than',
	lte: 'Is Less Than or Equal To',
	between: 'Is Between',
	before: 'Is Before',
	after: 'Is After',
	on_or_before: 'Is On or Before',
	on_or_after: 'Is On or After',
	true: 'Is True',
	false: 'Is False',
	any: 'Is Any Of',
	none: 'Is None Of',
	has_any: 'Has Any Of',
	has_all: 'Has All Of',
	has_none: 'Has None Of',
	empty: 'Is Empty',
	not_empty: 'Is Not Empty',
};

const option = ({ id, name, description }: Pick<Field, 'id' | 'name' | 'description'>) => ({
	name,
	value: id,
	...(description && { description }),
});

/** Fields of the chosen table that pass, in the order of the table, and nothing without a table. */
async function fieldOptions(
	ctx: ILoadOptionsFunctions,
	isOffered: (field: Field) => boolean,
	system: INodePropertyOptions[] = [],
): Promise<INodePropertyOptions[]> {
	const fields = await openFields(ctx);
	return fields ? uniqueNames([...fields.filter(isOffered).map(option), ...system]) : [];
}

async function getFields(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await fieldOptions(this, () => true);
}

async function getSortableFields(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await fieldOptions(this, (field) => field.sortable, systemOptions(UPDATED_AT_SORT));
}

/** A saved view cannot be sorted by the time of the last change. */
async function getViewSortFields(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const system = systemOptions(UPDATED_AT_SORT).filter(({ value }) => value !== 'updated_at');
	return await fieldOptions(this, (field) => field.sortable, system);
}

async function getFilterableFields(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await fieldOptions(this, (field) => field.filterable, systemOptions('Updated At'));
}

/** A saved view filters only by fields of the table, not by the values of the system. */
async function getViewFilterFields(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await fieldOptions(this, (field) => field.filterable);
}

async function getLinkFields(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await fieldOptions(this, (field) => field.type === 'relation');
}

/** Only these can decide in Create or Update which row is meant, because their values are unique. */
async function getKeyFields(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await fieldOptions(this, (field) => field.is_key);
}

/** Operators of the field next to it in the same rule. All of them while that field is not known. */
async function getFilterOperators(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const chosen = this.getCurrentNodeParameter('&field');
	const name = typeof chosen === 'string' ? chosen : '';
	const system = SYSTEM_OPS.get(name);
	const fields = system || name === '' ? undefined : await openFields(this);
	const field = fields && findByIdOrName(fields, name, (item) => item.name);
	const operators = system ?? field?.filter_ops ?? FilterOpValues;
	return operators.map((value) => ({ name: OPERATOR_NAMES[value] ?? value, value }));
}

/** What a run does besides filling fields has to be seen before it is chosen. */
function enrichmentLabel({ name, starts_from: startsFrom, sends_to: sendsTo }: Enrichment): string {
	const adds = startsFrom === 'nothing' ? ' (adds new rows)' : '';
	return `${name}${adds}${sendsTo.length ? ` (sends to ${sendsTo.join(', ')})` : ''}`;
}

async function enrichmentOptions(
	ctx: ILoadOptionsFunctions,
	isOffered: (enrichment: Enrichment) => boolean,
): Promise<INodePropertyOptions[]> {
	const table = openTable(ctx);
	if (!table) return [];
	const path = apiPath`/tables/${table.tableId}/enrichments`;
	const options: INodePropertyOptions[] = [];
	for await (const page of apiRequestAll<Enrichment>(ctx, { method: 'GET', path, qs: table.qs })) {
		options.push(
			...page
				.filter(isOffered)
				.map((enrichment) =>
					option({
						id: enrichment.id,
						name: enrichmentLabel(enrichment),
						description: enrichment.problem,
					}),
				),
		);
	}
	return uniqueNames(options);
}

/** All enrichments of the table. The description says why one cannot run now. */
async function getEnrichments(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await enrichmentOptions(this, () => true);
}

/** A later version of the API can add other ways to start, which this step cannot do. */
const STARTS: readonly string[] = ['rows', 'nothing'];

async function getRunnableEnrichments(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	return await enrichmentOptions(
		this,
		({ runnable, starts_from: startsFrom }) => runnable && STARTS.includes(startsFrom),
	);
}

async function branchOptions(
	ctx: ILoadOptionsFunctions,
	tableId: string | undefined,
): Promise<INodePropertyOptions[]> {
	if (!tableId) return [];
	const path = apiPath`/tables/${tableId}`;
	const { branches } = await apiRequest<Table>(ctx, { method: 'GET', path });
	return uniqueNames(
		branches.map(({ id, name, is_default: isDefault }) => ({
			name: isDefault ? `${name} (Default)` : name,
			value: id,
		})),
	);
}

async function getBranches(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return await branchOptions(this, openTable(this)?.tableId);
}

/** Branches of the table that a new link leads to. */
async function getLinkBranches(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const given = this.getNodeParameter('linkTableId', '');
	return await branchOptions(this, idFrom(this.getNode(), 'table', given));
}

export const loadOptions = {
	getBranches,
	getEnrichments,
	getFields,
	getFilterableFields,
	getFilterOperators,
	getKeyFields,
	getLinkBranches,
	getLinkFields,
	getRunnableEnrichments,
	getSortableFields,
	getViewFilterFields,
	getViewSortFields,
};
