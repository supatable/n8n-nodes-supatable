import type { INode, JsonObject } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';
import type { OperationId, Problem, ProblemError } from '../generated/contract';
import { OPERATIONS } from '../generated/contract';
import { hintOf } from './hints';

/** Codes of requests without an answer. They are ours, the contract does not have them. */
export const NO_ANSWER = 'no_answer';
export const NO_CONNECTION = 'no_connection';
export const OUT_OF_TIME = 'out_of_time';

/** The request never left n8n, so nothing can have been changed. */
const NOT_SENT = new Set(['EAI_AGAIN', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'ENOTFOUND']);

const CREDENTIAL = /\b(?:sak|satr?)(?:_|%5F)[a-z]{2,8}(?:_|%5F)[\w%-]+/gi;
const ROW_POINTER = /^#?\/(?:rows|row_ids)\/(\d+)(?:\/|$)/;

export type ErrorContext = {
	operationId?: OperationId;
	/** The input item the request was made for. */
	itemIndex?: number;
	/** For a request with several rows: the input item of each row, in the order of the request. */
	itemIndexes?: readonly number[];
	/** How often the request was sent. */
	attempts?: number;
	/** An attempt before the last one ended without a clear result. */
	wasLost?: boolean;
};

export const withoutCredentials = (text: string): string =>
	text.replace(CREDENTIAL, '[credential]');

function clean<T>(value: T): T {
	return JSON.parse(withoutCredentials(JSON.stringify(value))) as T;
}

function parsed(body: unknown): unknown {
	if (typeof body !== 'string') return body;
	try {
		return JSON.parse(body);
	} catch {
		return undefined;
	}
}

/** The problem in an answer that is not a success, also when something in between sent the answer. */
export function readProblem(status: number, body: unknown): Problem {
	const value = parsed(body) as Partial<Problem> | null | undefined;
	const passing = status === 429 || status >= 500;
	const isProblem = typeof value === 'object' && typeof value?.code === 'string';
	const { errors, ...found }: Partial<Problem> = isProblem ? clean(value) : {};
	return {
		...found,
		...(Array.isArray(errors) && { errors }),
		type: found.type ?? 'about:blank',
		title: found.title ?? `Supatable answered with status ${status}`,
		status,
		code: found.code ?? '',
		request_id: found.request_id ?? '',
		retryable: found.retryable ?? passing,
	};
}

/** The problem of a request that ended with a network code and without an answer. */
export function noAnswer(networkCode: string): Problem {
	const isSent = !NOT_SENT.has(networkCode);
	return {
		type: 'about:blank',
		title: isSent ? 'Supatable did not answer' : 'Supatable could not be reached',
		status: 0,
		detail: isSent
			? `The connection ended without an answer (${networkCode}).`
			: `There was no connection to the API (${networkCode}).`,
		code: isSent ? NO_ANSWER : NO_CONNECTION,
		request_id: '',
		retryable: true,
	};
}

/** The problem when the wait clock ran out before this request could be sent. */
export function notSentInTime(): Problem {
	return {
		type: 'about:blank',
		title: 'The request was not sent',
		status: 0,
		detail: 'The time ran out before this request could be sent.',
		code: OUT_OF_TIME,
		request_id: '',
		retryable: true,
	};
}

/** The problem behind an error of `apiRequest`, undefined for any other error. */
export function problemOf(error: unknown): Problem | undefined {
	if (!(error instanceof NodeApiError)) return undefined;
	const problem = error.errorResponse as Partial<Problem> | undefined;
	return typeof problem?.code === 'string' && typeof problem.retryable === 'boolean'
		? (problem as Problem)
		: undefined;
}

/** The thing itself is gone. Another 404 says that the address is wrong or the API is off. */
export const isGone = (error: unknown): boolean => problemOf(error)?.code === 'not_found';

/** Position in the request of the row an entry is about. */
export function rowIndexOf(entry: ProblemError): number | undefined {
	const index = ROW_POINTER.exec(entry.pointer ?? '')?.[1];
	return index === undefined ? undefined : Number(index);
}

/** Entries by position in the request. Entries that name no row are left out. */
export function entriesByRow(problem: Problem): Map<number, ProblemError[]> {
	const rows = new Map<number, ProblemError[]>();
	for (const entry of problem.errors ?? []) {
		const index = rowIndexOf(entry);
		if (index !== undefined) rows.set(index, [...(rows.get(index) ?? []), entry]);
	}
	return rows;
}

/** The same problem with only the entries of one row, for the error of its item. */
export function problemOfRow(problem: Problem, row: number): Problem {
	const errors = entriesByRow(problem).get(row) ?? [];
	return { ...problem, detail: undefined, errors };
}

/** After no answer, or an answer that lost its work, nobody but the API knows if it was done. */
export const isLost = ({ code, status }: Problem): boolean => code === NO_ANSWER || status >= 500;

const SELF_CONFLICTS = new Set([
	'updateView version_conflict',
	'changeLinks version_conflict',
	'undoRun run_not_undoable',
	'pauseRun run_not_pausable',
	'resumeRun run_not_resumable',
]);

/** A final refusal settles an attempt that was lost before, a passing one does not. */
function doubtHint(problem: Problem, { operationId: id, attempts, wasLost }: ErrorContext): string {
	if (attempts === 0) return '';
	// The repeat of a change that was saved meets its own result.
	if (wasLost && SELF_CONFLICTS.has(`${id} ${problem.code}`)) {
		return 'An earlier attempt ended without a clear result and may have made the change. Check it before you repeat this step.';
	}
	const isRepeatable = id !== undefined && OPERATIONS[id].repeat === 'natural';
	if (isRepeatable || !(isLost(problem) || (wasLost && problem.retryable))) return '';
	if (id === 'createImport') {
		return 'The import may have started. Look at the table before you repeat this step.';
	}
	return id === 'startRun' || id === 'retryRun'
		? 'The run may have started. Check Run: Get Many before you repeat this step.'
		: 'The change may have been saved. Check it before you repeat this step.';
}

/** One part of a JSON Pointer in a URI fragment. A part with a wrong escape is shown as it came. */
function decoded(part: string): string {
	let text = part;
	try {
		text = decodeURIComponent(part);
	} catch {
		text = part;
	}
	return text.replace(/~1/g, '/').replace(/~0/g, '~');
}

function placeOf({ pointer, parameter }: ProblemError): string {
	if (parameter) return `${parameter}: `;
	const last = pointer?.split('/').pop();
	return last && !/^(?:#|\d+)$/.test(last) ? `${decoded(last)}: ` : '';
}

function entryText({ code, errors = [] }: Problem): string {
	const [first] = errors;
	if (!first) return '';
	// Each entry is another thing that a person has to change.
	if (code === 'field_in_use') return errors.map(({ detail }) => detail).join(' ');
	const more = errors.length > 1 ? ` (and ${errors.length - 1} more)` : '';
	return `${placeOf(first)}${first.detail}${more}`;
}

function describe(problem: Problem, context: ErrorContext): string {
	const { attempts = 1, operationId, wasLost } = context;
	const isRepeated = problem.detail === problem.errors?.[0]?.detail;
	const reference = [
		problem.code && `Code: ${problem.code}.`,
		problem.request_id && `Request: ${problem.request_id}.`,
		attempts > 1 && `Sent ${attempts} times.`,
	];
	return [
		isRepeated ? '' : problem.detail,
		entryText(problem),
		hintOf(problem, operationId, wasLost),
		doubtHint(problem, context),
		...reference,
	]
		.filter((part) => part)
		.join(' ');
}

function itemOf(problem: Problem, { itemIndex, itemIndexes }: ErrorContext): number | undefined {
	const [first] = entriesByRow(problem).keys();
	return first === undefined ? itemIndex : (itemIndexes?.[first] ?? itemIndex);
}

/** The error a person sees. It is built from the problem alone, so no request and no key is in it. */
export function apiError(node: INode, problem: Problem, context: ErrorContext = {}): NodeApiError {
	const safe = clean(problem);
	const error = new NodeApiError(node, safe as unknown as JsonObject, {
		message: safe.title,
		description: describe(safe, context),
		httpCode: safe.status ? String(safe.status) : undefined,
		itemIndex: itemOf(safe, context),
	});
	if (!safe.status) error.httpCode = null;
	return error;
}
