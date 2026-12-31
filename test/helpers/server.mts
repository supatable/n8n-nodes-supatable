import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import type { ErrorCode, Problem } from '../../nodes/Supatable/generated/contract';
import { ERROR_CODES } from '../../nodes/Supatable/generated/contract';
import type { FakeConnection } from './http.mts';

/** A key with the form of a real one. It opens nothing. */
export const TEST_KEY = `sak_eu_UnitTestKey1_${'NotASecretOfTheRealApi'.padStart(43, '0')}000000`;

export type StubRequest = {
	method: string;
	/** With the query, as sent. */
	path: string;
	headers: IncomingHttpHeaders;
	body: string;
};

export type StubReply =
	| { status?: number; body?: unknown; headers?: Record<string, string> }
	/** Closes the connection without an answer. */
	| 'drop'
	/** Never answers. */
	| 'silent';

export type StubServer = {
	requests: StubRequest[];
	/** Answers in order. The last one stays for all further requests. */
	reply(...replies: StubReply[]): void;
	connection(credentials?: Record<string, string>): FakeConnection;
	close(): Promise<void>;
};

/** A body as the API sends it for a code. */
export function problem(code: ErrorCode, more: Partial<Problem> = {}): Problem {
	const status = ERROR_CODES[code];
	return {
		type: `https://docs.supatable.co/api/errors#${code}`,
		title: `Title of ${code}.`,
		status,
		code,
		request_id: 'req_unit',
		retryable: status === 429 || status >= 500,
		...more,
	};
}

export const problemReply = (
	code: ErrorCode,
	more: Partial<Problem> = {},
	retryAfter?: number,
): StubReply => ({
	status: ERROR_CODES[code],
	body: problem(code, more),
	headers: {
		'content-type': 'application/problem+json',
		...(retryAfter !== undefined && { 'retry-after': String(retryAfter) }),
	},
});

function answer(response: ServerResponse, reply: StubReply): void {
	if (reply === 'silent') return;
	if (reply === 'drop') {
		response.destroy();
		return;
	}
	const { status = 200, body, headers = { 'content-type': 'application/json' } } = reply;
	response.writeHead(status, headers);
	response.end(typeof body === 'string' || body === undefined ? body : JSON.stringify(body));
}

/** A small HTTP server for unit tests, which must not need the mock API outside this package. */
export async function startStub(): Promise<StubServer> {
	const requests: StubRequest[] = [];
	let replies: StubReply[] = [{ body: {} }];
	const server = createServer(async (request, response) => {
		const { method = '', url = '', headers } = request;
		requests.push({ method, path: url.replace(/^\/v1/, ''), headers, body: await text(request) });
		const [next = 'drop'] = replies;
		if (replies.length > 1) replies = replies.slice(1);
		answer(response, next);
	});
	await new Promise<void>((resolve) => {
		server.listen(0, '127.0.0.1', resolve);
	});
	const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
	return {
		requests,
		reply: (...next) => {
			replies = next;
		},
		connection: (credentials = {}) => ({
			server: url,
			credentials: { apiKey: TEST_KEY, ...credentials },
		}),
		close: () =>
			new Promise((resolve, reject) => {
				server.close((error) => (error ? reject(error) : resolve()));
				server.closeAllConnections();
			}),
	};
}
