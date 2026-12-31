import type { FieldType, ILoadOptionsFunctions, ResourceMapperFields } from 'n8n-workflow';
import type { Field } from '../generated/contract';
import type { MapperField } from '../helpers/mapping';
import { openFields, ROW_ID } from '../helpers/mapping';

/** Types that have an input of their own in n8n. All others are text. */
const INPUT_TYPES = new Map<string, FieldType>([
	['number', 'number'],
	['boolean', 'boolean'],
	['date', 'dateTime'],
	['datetime', 'dateTime'],
	['select', 'options'],
	['multi_select', 'array'],
	['relation', 'array'],
]);

/** Types that Create or Update can compare. A key field can always be matched. */
const MATCHED_TYPES = ['text', 'url', 'number', 'date', 'datetime', 'select'];

type Rules = {
	isMatch: (field: Field) => boolean;
	isDefaultMatch?: (field: Field) => boolean;
	isRequired?: (field: Field) => boolean;
};

function inputOf({ type, choices }: Field): Pick<MapperField, 'type' | 'options'> {
	if (type === 'select' && choices.length === 0) return { type: 'string' };
	return {
		type: INPUT_TYPES.get(type) ?? 'string',
		...(type === 'select' && {
			options: choices.map(({ id, label }) => ({ name: label, value: id })),
		}),
	};
}

/**
 * A switch has no empty state: n8n would send false for each one that is shown. So a boolean starts
 * hidden, and a person adds it to set it.
 */
function columnOf(field: Field, { isMatch, isDefaultMatch, isRequired }: Rules): MapperField {
	const required = field.writable && (isRequired?.(field) ?? false);
	const defaultMatch = isDefaultMatch?.(field) ?? false;
	return {
		id: field.id,
		displayName: field.name,
		required,
		defaultMatch,
		canBeUsedToMatch: field.writable && isMatch(field),
		display: field.writable,
		readOnly: !field.writable,
		removed: !field.writable || (field.type === 'boolean' && !required && !defaultMatch),
		fieldType: field.type,
		...inputOf(field),
	};
}

const rowIdColumn = (defaultMatch: boolean, fields: readonly Field[]): MapperField => {
	const collides = fields.some(({ name }) => name.trim().toLowerCase() === 'row id');
	return {
		id: ROW_ID,
		displayName: collides ? 'Row ID (system)' : 'Row ID',
		required: false,
		defaultMatch,
		canBeUsedToMatch: true,
		display: true,
		readOnly: true,
		removed: false,
		type: 'string',
	};
};

async function getCreateColumns(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
	const fields = await openFields(this);
	if (!fields) return { fields: [] };
	const rules: Rules = { isMatch: () => false, isRequired: (field) => field.required };
	return { fields: fields.map((field) => columnOf(field, rules)) };
}

const canMatch = ({ filter_ops: ops }: Field): boolean =>
	ops.includes('eq') || (ops.includes('true') && ops.includes('false'));

/** Matches on the Row ID, or on one or more columns that the API can compare. */
async function getUpdateColumns(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
	const fields = await openFields(this);
	if (!fields) return { fields: [] };
	const rules: Rules = { isMatch: canMatch };
	return { fields: [rowIdColumn(true, fields), ...fields.map((field) => columnOf(field, rules))] };
}

/** The first key field starts as the match, because only its values belong to one row for sure. */
const keyRules = (key: Field | undefined, isMatch: Rules['isMatch']): Rules => ({
	isMatch,
	isDefaultMatch: (field) => field === key,
});

const firstKey = (fields: readonly Field[]) =>
	fields.find((field) => field.is_key && field.writable);

/** Matches on up to three fields or on the Row ID. */
async function getUpsertColumns(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
	const fields = await openFields(this);
	if (!fields) return { fields: [] };
	const key = firstKey(fields);
	const rules = keyRules(key, (field) => field.is_key || MATCHED_TYPES.includes(field.type));
	return {
		fields: [rowIdColumn(key === undefined, fields), ...fields.map((field) => columnOf(field, rules))],
	};
}

/** An import does not link rows, so it has no relation fields. */
const importedFields = async (ctx: ILoadOptionsFunctions): Promise<Field[] | undefined> =>
	(await openFields(ctx))?.filter(({ type }) => type !== 'relation');

/** Nothing is required here: an import refuses single rows and writes the others. */
async function getImportColumns(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
	const fields = await importedFields(this);
	if (!fields) return { fields: [] };
	return { fields: fields.map((field) => columnOf(field, { isMatch: () => false })) };
}

/** Matches on one key field, because an import has no other way to find a row. */
async function getImportUpsertColumns(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
	const fields = await importedFields(this);
	if (!fields) return { fields: [] };
	const key = firstKey(fields);
	if (!key) return { fields: [] };
	const rules = keyRules(key, (field) => field.is_key);
	return { fields: fields.map((field) => columnOf(field, rules)) };
}

export const resourceMapping = {
	getCreateColumns,
	getImportColumns,
	getImportUpsertColumns,
	getUpdateColumns,
	getUpsertColumns,
};
