export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const isObject = (value: Json | undefined): value is JsonObject =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

export function objectAt(value: Json | undefined, where: string): JsonObject {
	if (!isObject(value)) throw new Error(`${where} is not an object in the contract.`);
	return value;
}

export function textAt(value: Json | undefined, where: string): string {
	if (typeof value !== 'string') throw new Error(`${where} is not a text in the contract.`);
	return value;
}

export const listAt = (value: Json | undefined): Json[] => (Array.isArray(value) ? value : []);

/** Follows a `$ref` inside the document, otherwise returns the value itself. */
export function resolved(document: JsonObject, value: Json | undefined, where: string): JsonObject {
	const item = objectAt(value, where);
	if (typeof item.$ref !== 'string') return item;
	const path = item.$ref.replace(/^#\//, '').split('/');
	const target = path.reduce<Json | undefined>(
		(at, name) => (isObject(at) ? at[name] : undefined),
		document,
	);
	return resolved(document, target, item.$ref);
}

/** A literal in the style of this package. */
export const literal = (value: Json): string =>
	typeof value === 'string'
		? `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`
		: JSON.stringify(value);

export const propertyName = (name: string): string =>
	/^[A-Za-z_$][\w$]*$/.test(name) ? name : literal(name);
