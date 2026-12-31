import {
	type ICredentialDataDecryptedObject,
	type IDataObject,
	type IHttpRequestOptions,
	type IN8nHttpFullResponse,
	type INode,
	type JsonObject,
	NodeApiError,
	NodeOperationError,
} from 'n8n-workflow';
import { SupatableApi } from '../../credentials/SupatableApi.credentials';
import { API_BASE_URLS } from '../../nodes/Supatable/transport/hosts';

export type FakeConnection = {
	/** Local address with `/v1` that answers instead of the API. */
	server?: string;
	/** Left out: the node has no credential. */
	credentials?: ICredentialDataDecryptedObject;
	/** Overrides the timeout of a request, so that a test does not wait for it. */
	timeout?: number;
	abortSignal?: AbortSignal;
};

const credentialType = new SupatableApi();

/** What n8n throws for a request, with the request and so the key in it, as axios does. */
class AxiosError extends Error {
	readonly isAxiosError = true;
	readonly code: string;
	readonly config: IHttpRequestOptions;
	readonly response?: { status: number; headers: IDataObject; data: unknown };

	constructor(
		message: string,
		code: string,
		config: IHttpRequestOptions,
		response?: AxiosError['response'],
	) {
		super(message);
		this.name = 'AxiosError';
		this.code = code;
		this.config = config;
		this.response = response;
	}
}

function codeOf(error: unknown): string {
	const { name, cause } = error as { name?: string; cause?: { code?: string } };
	if (name === 'TimeoutError') return 'ECONNABORTED';
	if (name === 'AbortError') return 'ERR_CANCELED';
	return cause?.code === 'UND_ERR_SOCKET' ? 'ECONNRESET' : (cause?.code ?? 'ERR_BAD_REQUEST');
}

/** Only our own addresses are served, by the local server. Nothing in a test reaches the internet. */
function localUrl(url: string, server: string | undefined): string {
	const base = API_BASE_URLS.find((item) => url.startsWith(`${item}/`));
	if (!base || !server) throw new Error(`A test must not send a request to ${url}.`);
	return `${server}${url.slice(base.length)}`;
}

/** n8n sends a text as it is and leaves out an object without properties. */
function bodyOf({ method = 'GET', body }: IHttpRequestOptions): string | undefined {
	if (method === 'GET' || body === undefined || body === null) return undefined;
	if (typeof body === 'string') return body;
	return Object.keys(body).length > 0 ? JSON.stringify(body) : undefined;
}

function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}

async function send(options: IHttpRequestOptions, connection: FakeConnection) {
	const base = options.baseURL ? `${options.baseURL.replace(/\/$/, '')}` : '';
	const url = localUrl(`${base}${options.url}`, connection.server);
	const body = bodyOf(options);
	const headers = new Headers(options.headers as Record<string, string>);
	if (body !== undefined && !headers.has('content-type')) {
		headers.set('content-type', 'application/json');
	}
	const timeout = Math.min(connection.timeout ?? 20_000, options.timeout ?? 20_000);
	const signals = [connection.abortSignal, AbortSignal.timeout(timeout)];
	try {
		const response = await fetch(url, {
			method: options.method ?? 'GET',
			headers,
			body,
			redirect: options.disableFollowRedirect ? 'manual' : 'follow',
			signal: AbortSignal.any(signals.filter((item) => item !== undefined)),
		});
		return { response, text: await response.text() };
	} catch (error) {
		throw new AxiosError(`connect to ${options.url}`, codeOf(error), options);
	}
}

async function httpRequest(
	options: IHttpRequestOptions,
	connection: FakeConnection,
): Promise<IN8nHttpFullResponse | unknown> {
	if (options.qs) throw new Error('The fake sends no `qs`. Put the query into the address.');
	const { response, text } = await send(options, connection);
	const headers = Object.fromEntries(response.headers);
	const body = parsed(text);
	if (!response.ok && !options.ignoreHttpStatusErrors) {
		const answer = { status: response.status, headers, data: body };
		const text = `Request failed with status code ${response.status}`;
		throw new AxiosError(text, 'ERR_BAD_REQUEST', options, answer);
	}
	const { status: statusCode, statusText: statusMessage } = response;
	return options.returnFullResponse ? { body, headers, statusCode, statusMessage } : body;
}

export function credentialsOf(node: INode, connection: FakeConnection) {
	return async (type: string): Promise<ICredentialDataDecryptedObject> => {
		if (type !== credentialType.name || !connection.credentials) {
			const text = `Node "${node.name}" does not have any credentials of type "${type}" set`;
			throw new NodeOperationError(node, text);
		}
		const defaults = credentialType.properties
			.filter((item) => item.type !== 'notice')
			.map((item) => [item.name, item.default]);
		return { ...Object.fromEntries(defaults), ...connection.credentials };
	};
}

/** `helpers.httpRequestWithAuthentication` with the real credential and real HTTP to the local server. */
export function requestWithAuthentication(node: INode, connection: FakeConnection) {
	return async (type: string, options: IHttpRequestOptions): Promise<unknown> => {
		try {
			const credentials = await credentialsOf(node, connection)(type);
			return await httpRequest(await credentialType.authenticate(credentials, options), connection);
		} catch (error) {
			throw new NodeApiError(node, error as JsonObject);
		}
	};
}
