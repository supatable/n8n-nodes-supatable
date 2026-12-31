import prettier, { type Options } from 'prettier';
import { parse } from 'yaml';
import { type JsonObject, listAt, literal, objectAt, textAt } from './document.mts';
import { errorCodesText, operationsText, readOperations } from './operations.mts';
import { reachable, typesText } from './types.mts';
import style from '../../.prettierrc.js';

const HEADER = `// Generated from integrations/contract/openapi.v1.yaml by "npm run contract:generate". Do not edit.
// A type that ends in "(string & {})" can get new values without a new version of the contract.`;

function constants(document: JsonObject): string {
	const version = textAt(objectAt(document.info, 'info').version, 'info/version');
	const [server] = listAt(document.servers);
	const url = textAt(objectAt(server, 'servers/0').url, 'servers/0/url');
	return `export const API_VERSION = ${literal(version)};\nexport const API_BASE_URL = ${literal(url)};`;
}

/** The text of `nodes/Supatable/generated/contract.ts` for a contract in YAML. */
export async function generateContract(yaml: string): Promise<string> {
	const document = objectAt(parse(yaml), 'The contract');
	const operations = readOperations(document);
	const { webhooks = {} } = document;
	const names = reachable(document, [...operations.map((item) => item.source), webhooks]);
	const parts = [
		HEADER,
		constants(document),
		errorCodesText(document),
		'export type ErrorCode = keyof typeof ERROR_CODES;',
		operationsText(operations),
		'export type OperationId = keyof typeof OPERATIONS;',
		typesText(document, names),
	];
	return prettier.format(parts.join('\n\n'), { ...(style as Options), parser: 'typescript' });
}
