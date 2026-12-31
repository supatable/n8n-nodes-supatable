import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	ResourceMapperField,
	ResourceMapperValue,
} from 'n8n-workflow';
import { NodeOperationError, tryToParseArray, tryToParseDateTime } from 'n8n-workflow';
import { choiceOf } from '../descriptions/choice';
import { currentTable } from '../descriptions/read';
import type { Field, FieldList, RowWriteResult, WriteMap, WriteValue } from '../generated/contract';
import { apiPath, apiRequest } from '../transport';

/** Name of the column in the mapper that stands for the ID of the row. */
export const ROW_ID = 'id';

/** n8n keeps the whole list of columns with the workflow, so the type of the API is there as well. */
export type MapperField = ResourceMapperField & { fieldType?: string };

export type MappingOptions = {
	operation: 'create' | 'update' | 'upsert';
	/** Names or IDs to leave out in automatic mapping, separated by commas. */
	ignoreFields?: string;
};

export type MappedRow = { fields: WriteMap; rowId?: string; match: WriteMap; matchOn: string[] };

/** A time without an offset, as the date picker of n8n gives it. */
const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const MIDNIGHT = /^\d{4}-\d{2}-\d{2}T00:00(?::00(?:\.0+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/;
const BOOLEAN_TRUE = /^(?:true|yes|1)$/i;
const BOOLEAN_FALSE = /^(?:false|no|0)$/i;

const isObject = (value: unknown): value is IDataObject =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const isBlank = (value: unknown) =>
	value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

/**
 * Two names are the same field when the API says so: without case, and with spaces and punctuation
 * as one separator. Letters outside a-z count as well, so that "Größe" is not "Grüße".
 */
function nameKey(name: string): string {
	const plain = name.trim().normalize('NFC').toLowerCase();
	const latin = plain.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
	const others = plain.replace(/[^\p{L}\p{N}\p{M}]|[a-z0-9]/gu, '');
	return latin === '' && others === '' ? '' : `${latin}|${others}`;
}

/** The entry an ID or a name stands for. An ID wins when both could match. */
export function findByIdOrName<T extends { id: string }>(
	list: readonly T[],
	idOrName: string,
	nameOf: (entry: T) => string,
): T | undefined {
	const key = nameKey(idOrName);
	return (
		list.find((entry) => entry.id === idOrName) ??
		list.find((entry) => nameOf(entry) === idOrName) ??
		(key === '' ? undefined : list.find((entry) => nameKey(nameOf(entry)) === key))
	);
}

const withoutZeroMs = (iso: string): string => iso.replace(/\.000(?=[Z+-])/, '');

function invalidDate(ctx: IExecuteFunctions, itemIndex: number, column: string): never {
	throw new NodeOperationError(ctx.getNode(), `The date in "${column}" is not valid`, {
		description:
			'Check the expression that gives this date. Nothing was sent, so existing values stay as they are.',
		itemIndex,
	});
}

/** Dates of JavaScript and Luxon have no form in JSON that keeps their offset, so they become text. */
function plainValue(
	ctx: IExecuteFunctions,
	itemIndex: number,
	column: string,
	value: unknown,
): WriteValue {
	if (value instanceof Date) {
		if (Number.isNaN(value.getTime())) invalidDate(ctx, itemIndex, column);
		return withoutZeroMs(value.toISOString());
	}
	if (isObject(value) && typeof value.toISO === 'function') {
		const iso = (value as unknown as { toISO(): string | null }).toISO();
		if (!iso) invalidDate(ctx, itemIndex, column);
		return withoutZeroMs(iso);
	}
	return value as WriteValue;
}

function withOffset(text: string, timezone: string): string {
	const moment = tryToParseDateTime(text, timezone).toISO({ suppressMilliseconds: true });
	return moment?.startsWith(text.slice(0, 10)) ? moment : text;
}

/** Gives a time of the date picker the form of the API. Any other text is left to the API. */
function dateValue(text: string, field: MapperField, timezone: string): string {
	if (field.fieldType === 'date')
		return LOCAL_TIME.test(text) || MIDNIGHT.test(text) ? text.slice(0, 10) : text;
	return LOCAL_TIME.test(text) ? withOffset(text, timezone) : text;
}

/** The list editor of n8n gives text. Text that is no list goes on as it is, for Typecast. */
function listValue(text: string): WriteValue {
	try {
		return tryToParseArray(text) as string[];
	} catch {
		return text;
	}
}

function formValue(
	ctx: IExecuteFunctions,
	itemIndex: number,
	column: string,
	value: unknown,
	field: MapperField | undefined,
	timezone: string,
): WriteValue {
	const plain = plainValue(ctx, itemIndex, column, value);
	if (typeof plain !== 'string') return plain;
	if (field?.type === 'array') return listValue(plain);
	return field?.type === 'dateTime' ? dateValue(plain, field, timezone) : plain;
}

/** A field left empty in the form is not sent. Null, which only an expression gives, clears it. */
function definedBelow(
	ctx: IExecuteFunctions,
	itemIndex: number,
	columns: ResourceMapperValue,
	timezone: string,
	operation: MappingOptions['operation'],
): WriteMap {
	const schema = new Map((columns.schema ?? []).map((field) => [field.id, field as MapperField]));
	const matched = operation === 'create' ? [] : (columns.matchingColumns ?? []);
	const isShown = (id: string) => schema.get(id)?.removed !== true || matched.includes(id);
	return Object.fromEntries(
		Object.entries(columns.value ?? {})
			.filter(([id, value]) => value !== undefined && value !== '' && isShown(id))
			.map(([id, value]) => {
				const field = schema.get(id);
				return [id, formValue(ctx, itemIndex, field?.displayName ?? id, value, field, timezone)];
			}),
	);
}

/**
 * Google Sheets gives an empty text for an empty cell. Only a text field can hold that. Null clears a
 * field of any type, also one that was added to the table after the columns were saved.
 */
function inputValue(
	ctx: IExecuteFunctions,
	itemIndex: number,
	name: string,
	value: unknown,
	schema: MapperField[],
	timezone: string,
): WriteValue {
	const fields = schema.filter(({ id }) => id !== ROW_ID);
	const column = findByIdOrName(fields, name, (field) => field.displayName);
	if (value === '') return column?.fieldType === 'text' ? '' : null;
	const plain = plainValue(ctx, itemIndex, column?.displayName ?? name, value);
	return typeof plain === 'string' && column?.type === 'dateTime'
		? dateValue(plain, column, timezone)
		: plain;
}

/** `fields` of the item when it is an object, as in rows of this node, otherwise the item itself. */
function fromInput(
	ctx: IExecuteFunctions,
	itemIndex: number,
	json: IDataObject,
	schema: MapperField[],
	timezone: string,
	ignoreFields = '',
): WriteMap {
	const ignored = new Set(ignoreFields.split(',').map((name) => name.trim()));
	return Object.fromEntries(
		Object.entries(isObject(json.fields) ? json.fields : json)
			.filter(([name, value]) => value !== undefined && !ignored.has(name))
			.map(([name, value]) => [name, inputValue(ctx, itemIndex, name, value, schema, timezone)]),
	);
}

/** The key under which the values have a matching column: its ID, or its name in the input. */
function keyOfColumn(values: WriteMap, column: string, schema: MapperField[]): string | undefined {
	if (values[column] !== undefined) return column;
	const name = schema.find((field) => field.id === column)?.displayName;
	if (name === undefined) return undefined;
	const keys = Object.keys(values).map((id) => ({ id }));
	return findByIdOrName(keys, name, (key) => key.id)?.id;
}

function matchValues(values: WriteMap, matchOn: string[], schema: MapperField[]) {
	const found = matchOn.flatMap((column) => {
		const key = keyOfColumn(values, column, schema);
		return key === undefined ? [] : [{ column, key }];
	});
	return {
		match: Object.fromEntries(found.map(({ column, key }) => [column, values[key]])),
		keys: found.map(({ key }) => key),
	};
}

const without = (values: WriteMap, keys: string[]): WriteMap =>
	Object.fromEntries(Object.entries(values).filter(([key]) => !keys.includes(key)));

/** An update without a value to match would change no row, or the wrong ones. */
function checkMatch(ctx: IExecuteFunctions, row: MappedRow, byId: boolean, itemIndex: number) {
	const hasMatch = byId
		? Boolean(row.rowId)
		: row.matchOn.length > 0 && row.matchOn.every((column) => !isBlank(row.match[column]));
	if (hasMatch) return;
	const message = byId ? 'The Row ID is empty' : 'A column to match on has no value';
	throw new NodeOperationError(ctx.getNode(), message, {
		description: byId
			? 'Map the ID of the row to change, or match on other columns.'
			: 'Choose at least one column to match on and give each of them a value. After a field was renamed, refresh the list of columns.',
		itemIndex,
	});
}

function castBoolean(value: unknown): boolean | undefined {
	if (value === 1) return true;
	if (value === 0) return false;
	if (typeof value !== 'string') return undefined;
	const text = value.trim();
	if (BOOLEAN_TRUE.test(text)) return true;
	if (BOOLEAN_FALSE.test(text)) return false;
	return undefined;
}

/**
 * `matchFilter` picks `true` or `false` from the JS type, so text on a boolean match column would
 * become `eq` and fail on the API. Convert API boolean words when Typecast is on, else refuse.
 */
function resolveBooleanMatches(
	ctx: IExecuteFunctions,
	match: WriteMap,
	matchOn: string[],
	schema: MapperField[],
	itemIndex: number,
): WriteMap {
	const booleans = matchOn.flatMap((column) => {
		const field = findByIdOrName(schema, column, (entry) => entry.displayName);
		return field?.fieldType === 'boolean' ? [{ column, field }] : [];
	});
	if (booleans.length === 0) return match;
	const isTypecast = ctx.getNodeParameter('options.typecast', itemIndex, false) === true;
	const resolved: WriteMap = { ...match };
	for (const { column, field } of booleans) {
		const value = resolved[column];
		if (typeof value === 'boolean') continue;
		const cast = isTypecast ? castBoolean(value) : undefined;
		if (cast !== undefined) {
			resolved[column] = cast;
			continue;
		}
		const name = field.displayName || column;
		const description = isTypecast
			? 'Map true or false.'
			: 'Map true or false. To match on a text such as "yes" or "1", turn on Typecast.';
		throw new NodeOperationError(
			ctx.getNode(),
			`"${name}" is a Yes or No field, and "${String(value)}" is not true or false`,
			{ description, itemIndex },
		);
	}
	return resolved;
}

/**
 * Reads the mapper `columns` for one item. It reads the whole parameter, because n8n checks and
 * converts `columns.value`: null gets lost, long numbers are rounded and dates get a time.
 */
export function mapRow(
	ctx: IExecuteFunctions,
	itemIndex: number,
	{ operation, ignoreFields }: MappingOptions,
): MappedRow {
	const columns = ctx.getNodeParameter('columns', itemIndex) as ResourceMapperValue;
	const { json } = ctx.getInputData()[itemIndex];
	const mappingMode = choiceOf(
		ctx.getNode(),
		'Mapping Mode',
		columns.mappingMode,
		['defineBelow', 'autoMapInputData'] as const,
		{ itemIndex },
	);
	const isAutomatic = mappingMode === 'autoMapInputData';
	const timezone = ctx.getTimezone();
	const schema = columns.schema ?? [];
	const values = isAutomatic
		? fromInput(ctx, itemIndex, json, schema, timezone, ignoreFields)
		: definedBelow(ctx, itemIndex, columns, timezone, operation);
	if (operation === 'create') return { fields: values, match: {}, matchOn: [] };
	const matching = columns.matchingColumns ?? [];
	const byId = matching.includes(ROW_ID);
	if (byId && matching.some((column) => column !== ROW_ID)) {
		throw new NodeOperationError(ctx.getNode(), 'The Row ID cannot be matched together with fields', {
			description: 'Match on the Row ID alone, or remove Row ID to match on fields.',
			itemIndex,
		});
	}
	const id = isAutomatic ? json[ROW_ID] : values[ROW_ID];
	const isIdAmongValues = isAutomatic ? byId && !isObject(json.fields) : true;
	const matchOn = byId ? [] : matching;
	const others = isIdAmongValues ? without(values, [ROW_ID]) : values;
	const { match, keys } = matchValues(others, matchOn, schema);
	const row: MappedRow = {
		fields: operation === 'update' ? without(others, keys) : others,
		...(byId && !isBlank(id) && { rowId: String(id).trim() }),
		match,
		matchOn,
	};
	if (operation === 'update') {
		checkMatch(ctx, row, byId, itemIndex);
		row.match = resolveBooleanMatches(ctx, row.match, matchOn, schema, itemIndex);
	}
	return row;
}

/** Query of every call that gives rows back. Names are the default, as in the option Field Keys. */
export const rowQuery = (options: { branchId?: string; fieldKey?: 'id' | 'name' }): IDataObject => ({
	field_key: options.fieldKey ?? 'name',
	...(options.branchId && { branch_id: options.branchId }),
});

/** A written row as output: the row itself with what was done. Without `rows:read` only its ID. */
export function writtenRow(result: RowWriteResult): IDataObject {
	const { row, row_id: id, operation, status, version, converted_field_ids: converted } = result;
	return { ...row, id, status, version, operation, converted_field_ids: converted };
}

/** The table and branch chosen in the open node, undefined as long as there is no table. */
export function openTable(ctx: ILoadOptionsFunctions) {
	const given: unknown = ctx.getNodeParameter('tableId', '');
	if (isBlank(isObject(given) ? given.value : given)) return undefined;
	const { tableId, branchId } = currentTable(ctx);
	return { tableId, qs: { branch_id: branchId } };
}

/** Fields of that table, undefined as long as there is no table. */
export async function openFields(ctx: ILoadOptionsFunctions): Promise<Field[] | undefined> {
	const table = openTable(ctx);
	if (!table) return undefined;
	const path = apiPath`/tables/${table.tableId}/fields`;
	return (await apiRequest<FieldList>(ctx, { method: 'GET', path, qs: table.qs })).data;
}
