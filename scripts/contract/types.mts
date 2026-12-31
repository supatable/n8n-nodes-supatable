import {
	isObject,
	type Json,
	type JsonObject,
	listAt,
	literal,
	objectAt,
	propertyName,
} from './document.mts';

const REFERENCE = /^#\/components\/schemas\/(\w+)$/;
const CONDITION = new Set(['not', 'required']);

const PRIMITIVES: Record<string, string> = {
	string: 'string',
	integer: 'number',
	number: 'number',
	boolean: 'boolean',
	null: 'null',
};

const isCondition = (schema: Json): boolean =>
	isObject(schema) && Object.keys(schema).every((key) => CONDITION.has(key));

const union = (parts: string[]): string => [...new Set(parts)].join(' | ');
const grouped = (type: string): string => (/[|&]/.test(type) ? `(${type})` : type);

function enumType(schema: JsonObject): string {
	const values = union(listAt(schema.enum).map(literal));
	return schema['x-extensible-enum'] === true ? `${values} | (string & {})` : values;
}

function objectType(schema: JsonObject): string {
	const required = new Set(listAt(schema.required));
	const extra = schema.additionalProperties;
	const lines = Object.entries(objectAt(schema.properties ?? {}, 'properties')).map(
		([name, value]) => `${propertyName(name)}${required.has(name) ? '' : '?'}: ${typeOf(value)};`,
	);
	if (isObject(extra)) lines.push(`[key: string]: ${typeOf(extra)};`);
	if (lines.length === 0) return 'Record<string, unknown>';
	return `{\n${lines.join('\n')}\n}`;
}

function primitiveType(name: Json, schema: JsonObject): string {
	if (name === 'array') {
		return schema.items === undefined ? 'unknown[]' : `${grouped(typeOf(schema.items))}[]`;
	}
	if (name === 'object') return objectType(schema);
	const type = typeof name === 'string' ? PRIMITIVES[name] : undefined;
	if (!type) throw new Error(`The generator does not know the type ${JSON.stringify(name)}.`);
	return type;
}

/** Rules such as "one of these two is required" have no form in a type and stay with the API. */
function alternatives(schema: JsonObject): string | undefined {
	const items = [...listAt(schema.anyOf), ...listAt(schema.oneOf)];
	const types = items.filter((item) => !isCondition(item));
	return types.length > 0 ? union(types.map(typeOf)) : undefined;
}

function typeOf(value: Json): string {
	if (value === true) return 'unknown';
	const schema = objectAt(value, 'schema');
	if (typeof schema.$ref === 'string') {
		const name = REFERENCE.exec(schema.$ref)?.[1];
		if (!name) throw new Error(`The generator cannot follow ${schema.$ref}.`);
		return name;
	}
	if (schema.const !== undefined) return literal(schema.const);
	if (Array.isArray(schema.enum)) return enumType(schema);
	if (Array.isArray(schema.allOf))
		return schema.allOf.map((item) => grouped(typeOf(item))).join(' & ');
	const choice = alternatives(schema);
	if (choice) return choice;
	if (schema.type === undefined) return 'unknown';
	return union([schema.type].flat().map((name) => primitiveType(name, schema)));
}

/** Names of the schemas that a part of the document leads to, through other schemas as well. */
export function reachable(document: JsonObject, start: Json[]): Set<string> {
	const schemas = objectAt(objectAt(document.components, 'components').schemas, 'schemas');
	const components = objectAt(document.components, 'components');
	const names = new Set<string>();
	const seen = new Set<Json>();
	const visit = (value: Json | undefined): void => {
		if (typeof value !== 'object' || value === null || seen.has(value)) return;
		seen.add(value);
		if (isObject(value) && typeof value.$ref === 'string') {
			const [, , kind = '', name = ''] = value.$ref.split('/');
			if (kind === 'schemas') names.add(name);
			visit(kind === 'schemas' ? schemas[name] : objectAt(components[kind], kind)[name]);
		}
		for (const item of Object.values(value)) visit(item);
	};
	for (const item of start) visit(item);
	return names;
}

/** One exported type for each schema, in the order of the contract. Text enums also get their values. */
export function typesText(document: JsonObject, names: ReadonlySet<string>): string {
	const schemas = objectAt(objectAt(document.components, 'components').schemas, 'schemas');
	return Object.entries(schemas)
		.filter(([name]) => names.has(name))
		.map(([name, value]) => {
			const schema = objectAt(value, name);
			if (!Array.isArray(schema.enum)) return `export type ${name} = ${typeOf(schema)};`;
			const list = `${name}Values`;
			const open = schema['x-extensible-enum'] === true ? ' | (string & {})' : '';
			return `export const ${list} = [${schema.enum.map(literal).join(', ')}] as const;\nexport type ${name} = (typeof ${list})[number]${open};`;
		})
		.join('\n\n');
}
