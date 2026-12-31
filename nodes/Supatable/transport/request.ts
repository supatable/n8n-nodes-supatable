import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IN8nHttpFullResponse,
	IPollFunctions,
	IWebhookFunctions,
} from 'n8n-workflow';
import { NodeOperationError, sleep } from 'n8n-workflow';
import type { OperationId, Problem } from '../generated/contract';
import { API_BASE_URL, API_VERSION } from '../generated/contract';
import {
	apiError,
	isLost,
	noAnswer,
	notSentInTime,
	readProblem,
	withoutCredentials,
} from '../helpers/errors';
import { checkPath, queryText } from './address';
import { checkCancelled, isCancelled, WaitClock } from './cancel';
import { API_BASE_URLS } from './hosts';
import { isNatural, operationIdOf } from './operations';
import { patientPause, pauseBefore } from './retry';

export const CREDENTIAL_NAME = 'supatableApi';

/** Longer than the 60 seconds the API gives itself, so that its own answer comes first. */
const TIMEOUT = 65_000;

const NETWORK_CODES = new Set([
	'EAI_AGAIN',
	'ECONNABORTED',
	'ECONNREFUSED',
	'ECONNRESET',
	'EHOSTUNREACH',
	'ENETUNREACH',
	'ENOTFOUND',
	'EPIPE',
	'ERR_NETWORK',
	'ETIMEDOUT',
]);

export type SupatableContext =
	| IExecuteFunctions
	| IHookFunctions
	| ILoadOptionsFunctions
	| IPollFunctions
	| IWebhookFunctions;

/** For a refusal that ends by itself after a while: repeat for longer than usual. */
export type Patience = {
	code: Problem['code'];
	seconds: number;
	/** Runs before requests and after pauses. It throws when the step should not go on. */
	check: () => void;
	clock?: WaitClock;
};

export type ApiRequest = {
	method: IHttpRequestMethods;
	/** Below `/v1`. Build it with `apiPath`, which encodes the IDs. */
	path: string;
	qs?: IDataObject;
	body?: object;
	/** Without it a call that is not safe to repeat is sent only once. */
	idempotencyKey?: string;
	/** The input item the request is made for. */
	itemIndex?: number;
	/** For a request with several rows: the input item of each row, so that an error finds its item. */
	itemIndexes?: readonly number[];
	patience?: Patience;
	/** Shared time budget for waiting operations. */
	clock?: WaitClock;
	/** Longest retry pause in milliseconds. Default: 60 seconds. */
	maxPauseMs?: number;
	/** Added to the cancellation error when an execution stops during this call. */
	cancelHint?: string;
};

export type ApiFailure = {
	problem: Problem;
	operationId?: OperationId;
	attempts: number;
	wasLost: boolean;
	/** True when a retryable failure stopped only because the shared clock had too little time left. */
	outOfTime?: boolean;
};
export type ApiAnswer<T> = { body: T } | { failure: ApiFailure };

type Sent = { body: unknown } | { problem: Problem; retryAfter?: unknown };

/** An option can hold any text when a credential is made through n8n's own API, so it is compared. */
async function baseUrlOf(ctx: SupatableContext, itemIndex?: number): Promise<string> {
	const { baseUrl } = await ctx.getCredentials<{ baseUrl?: string }>(CREDENTIAL_NAME, itemIndex);
	const base = baseUrl || API_BASE_URL;
	if (API_BASE_URLS.includes(base)) return base;
	throw new NodeOperationError(ctx.getNode(), 'The API Base URL is not an address of Supatable', {
		description: 'Open the credential and choose one of the addresses. Nothing was sent.',
		itemIndex,
	});
}

/**
 * The body goes out as text, because n8n leaves out an object without properties and `{}` is a valid
 * body here. A redirect is not followed, because the API has none.
 */
function optionsOf(base: string, request: ApiRequest): IHttpRequestOptions {
	const { method, path, qs, body, idempotencyKey } = request;
	return {
		method,
		url: `${base}${path}${queryText(qs)}`,
		headers: {
			Accept: 'application/json',
			'Supatable-Version': API_VERSION,
			...(body && { 'Content-Type': 'application/json' }),
			...(idempotencyKey && { 'Idempotency-Key': idempotencyKey }),
		},
		...(body && { body: JSON.stringify(body) }),
		timeout: TIMEOUT,
		disableFollowRedirect: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	};
}

/** n8n wraps what the connection threw, so the code can sit on the error or on its cause. */
function networkCodeOf(error: unknown): string | undefined {
	const { code, cause } = (error ?? {}) as { code?: unknown; cause?: { code?: unknown } };
	return [code, cause?.code].find(
		(item): item is string => typeof item === 'string' && NETWORK_CODES.has(item),
	);
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function sendOnce(
	ctx: SupatableContext,
	options: IHttpRequestOptions,
	itemIndex?: number,
): Promise<Sent> {
	let response: IN8nHttpFullResponse;
	try {
		response = (await ctx.helpers.httpRequestWithAuthentication.call(ctx, CREDENTIAL_NAME, {
			...options,
		})) as IN8nHttpFullResponse;
	} catch (error) {
		if (isCancelled(ctx)) return { problem: noAnswer('ERR_CANCELED') };
		const code = networkCodeOf(error);
		if (code) return { problem: noAnswer(code) };
		// The original error holds the request with the key in its header, so only its text goes on.
		throw new NodeOperationError(ctx.getNode(), withoutCredentials(messageOf(error)), {
			itemIndex,
		});
	}
	const { statusCode, body, headers } = response;
	if (statusCode >= 200 && statusCode < 300) return { body: body === '' ? undefined : body };
	return { problem: readProblem(statusCode, body), retryAfter: headers['retry-after'] };
}

/** Sends a request and repeats it when that is worth it and safe. Gives a failure back as a value. */
export async function request<T>(
	ctx: SupatableContext,
	apiRequest: ApiRequest,
): Promise<ApiAnswer<T>> {
	const { method, path, idempotencyKey, itemIndex, patience, clock, maxPauseMs, cancelHint } =
		apiRequest;
	checkPath(ctx.getNode(), path, itemIndex);
	const operationId = operationIdOf(method, path);
	const isSafe = isNatural(operationId) || Boolean(idempotencyKey);
	const options = optionsOf(await baseUrlOf(ctx, itemIndex), apiRequest);
	const timer =
		clock ?? patience?.clock ?? (patience ? new WaitClock(patience.seconds * 1000) : undefined);
	const checkStop = () => {
		patience?.check();
		checkCancelled(ctx, itemIndex, cancelHint);
	};
	let wasLost = false;
	let lastProblem: Problem | undefined;
	let faultRepeats = 0;
	let patientRepeats = 0;
	for (let attempts = 1; ; attempts += 1) {
		checkStop();
		if (timer !== undefined && timer.leftMs <= 0) {
			return {
				failure: {
					problem: lastProblem ?? notSentInTime(),
					operationId,
					attempts: attempts - 1,
					wasLost,
					outOfTime: true,
				},
			};
		}
		const callOptions =
			timer === undefined
				? options
				: { ...options, timeout: Math.min(TIMEOUT, Math.max(1, Math.ceil(timer.leftMs))) };
		const started = Date.now();
		const sent = await sendOnce(ctx, callOptions, itemIndex);
		timer?.spend(Date.now() - started);
		if (!('problem' in sent)) return { body: sent.body as T };
		if (isCancelled(ctx)) checkStop();
		const { problem, retryAfter } = sent;
		const isPatient = isSafe && problem.code === patience?.code;
		if (isPatient) patientRepeats += 1;
		else faultRepeats += 1;
		const pause = isPatient
			? patientPause(patientRepeats, problem, { isSafe, retryAfter, left: timer?.leftMs ?? 0 })
			: pauseBefore(faultRepeats, problem, {
					isSafe,
					retryAfter,
					left: timer?.leftMs,
					maxPauseMs,
				});
		if (pause === null) {
			const outOfTime =
				timer !== undefined &&
				(isPatient
					? patientPause(patientRepeats, problem, { isSafe, retryAfter, left: Infinity }) !== null
					: pauseBefore(faultRepeats, problem, { isSafe, retryAfter, maxPauseMs }) !== null);
			return {
				failure: { problem, operationId, attempts, wasLost, ...(outOfTime && { outOfTime }) },
			};
		}
		lastProblem = problem;
		wasLost ||= isLost(problem);
		await sleep(pause);
		timer?.spend(pause);
		checkStop();
	}
}

export function errorOf(
	ctx: SupatableContext,
	{ problem, ...failure }: ApiFailure,
	{ itemIndex, itemIndexes }: ApiRequest,
) {
	return apiError(ctx.getNode(), problem, { ...failure, itemIndex, itemIndexes });
}

/** One call of the API. An answer without a body gives undefined. Every failure is a NodeApiError. */
export async function apiRequest<T = IDataObject>(
	ctx: SupatableContext,
	options: ApiRequest,
): Promise<T> {
	const answer = await request<T>(ctx, options);
	if ('failure' in answer) throw errorOf(ctx, answer.failure, options);
	return answer.body;
}
