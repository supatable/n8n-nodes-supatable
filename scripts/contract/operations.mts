import {
	isObject,
	type JsonObject,
	listAt,
	literal,
	objectAt,
	resolved,
	textAt,
} from './document.mts';

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

export type Operation = {
	id: string;
	method: string;
	path: string;
	scope: string | null;
	repeat: string;
	page: { in: string; maximum: number } | null;
	source: JsonObject;
};

function maximumOf(schema: JsonObject, where: string): number {
	if (typeof schema.maximum !== 'number') throw new Error(`${where} has no largest limit.`);
	return schema.maximum;
}

/** Where a list takes `limit` and `cursor`, or null when it answers in one piece. */
function pageOf(document: JsonObject, id: string, operation: JsonObject): Operation['page'] {
	const parameters = listAt(operation.parameters).map((item) => resolved(document, item, id));
	const named = (name: string) =>
		parameters.find((item) => item.in === 'query' && item.name === name);
	const limit = named('limit');
	if (limit && named('cursor')) {
		return { in: 'query', maximum: maximumOf(objectAt(limit.schema, id), id) };
	}
	if (!isObject(operation.requestBody)) return null;
	const body = resolved(document, operation.requestBody, id);
	const json = objectAt(objectAt(body.content, id)['application/json'], id);
	const { properties } = resolved(document, json.schema, id);
	if (!isObject(properties) || !properties.limit || !properties.cursor) return null;
	return { in: 'body', maximum: maximumOf(objectAt(properties.limit, id), id) };
}

/** Operations that an API key may call. The others belong to the apps of Supatable. */
export function readOperations(document: JsonObject): Operation[] {
	return Object.entries(objectAt(document.paths, 'paths')).flatMap(([path, item]) =>
		Object.entries(objectAt(item, path)).flatMap(([method, value]) => {
			if (!METHODS.includes(method)) return [];
			const source = objectAt(value, `${method} ${path}`);
			if (!listAt(source['x-credential-kinds']).includes('api_key')) return [];
			const id = textAt(source.operationId, `${method} ${path}`);
			const scope = source['x-required-scope'];
			return [
				{
					id,
					method: method.toUpperCase(),
					path,
					scope: typeof scope === 'string' ? scope : null,
					repeat: textAt(source['x-idempotency'], id),
					page: pageOf(document, id, source),
					source,
				},
			];
		}),
	);
}

export function operationsText(operations: readonly Operation[]): string {
	const lines = operations.map(({ id, method, path, scope, repeat, page }) => {
		const paging = page ? `{ in: ${literal(page.in)}, maximum: ${page.maximum} }` : 'null';
		return `\t${id}: { method: ${literal(method)}, path: ${literal(path)}, scope: ${literal(scope)}, repeat: ${literal(repeat)}, page: ${paging} },`;
	});
	return `export const OPERATIONS = {\n${lines.join('\n')}\n} as const;`;
}

export function errorCodesText(document: JsonObject): string {
	const groups = Object.entries(objectAt(document['x-error-codes'], 'x-error-codes'));
	const lines = groups.flatMap(([status, codes]) =>
		Object.keys(objectAt(codes, status)).map((code) => `\t${code}: ${status},`),
	);
	return `export const ERROR_CODES = {\n${lines.join('\n')}\n} as const;`;
}
