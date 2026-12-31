import { NodeApiError } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ErrorCode, OperationId, Problem } from '../../../nodes/Supatable/generated/contract';
import { ERROR_CODES } from '../../../nodes/Supatable/generated/contract';
import {
	apiError,
	entriesByRow,
	noAnswer,
	notSentInTime,
	OUT_OF_TIME,
	problemOf,
	readProblem,
} from '../../../nodes/Supatable/helpers/errors';
import type { ApiRequest } from '../../../nodes/Supatable/transport';
import { apiRequest } from '../../../nodes/Supatable/transport';
import {
	executeContext,
	failureOf,
	problem,
	problemReply,
	startStub,
	type StubServer,
} from '../../helpers/index.mts';

type Row = { code: ErrorCode; sent: number; more?: Partial<Problem>; text?: string };

const waiting = { retryable: true };

/** Section 7 of the spec: how often a repeat-safe request is sent, and what the text has to name. */
const TABLE: Row[] = [
	{ code: 'invalid_cursor', sent: 1 },
	{ code: 'invalid_credential', sent: 1, text: 'another region' },
	{ code: 'expired_credential', sent: 1, text: 'Create a new API key' },
	{ code: 'insufficient_credits', sent: 1, more: { meter: 'data_credits' }, text: 'data_credits' },
	{ code: 'estimate_exceeded', sent: 1, more: { meter: 'ai_credits' }, text: 'ai_credits' },
	{ code: 'missing_scope', sent: 1, more: { required_scope: 'rows:write' }, text: 'rows:write' },
	{
		code: 'plan_limit_reached',
		sent: 1,
		more: { limit: { name: 'webhooks', maximum: 2 } },
		text: 'Your team has reached its number of active webhooks.',
	},
	{
		code: 'plan_limit_reached',
		sent: 1,
		more: { limit: { name: 'stored_webhooks', maximum: 1000 } },
		text: 'Your team has too many webhooks, stopped ones included.',
	},
	{
		code: 'plan_limit_reached',
		sent: 1,
		more: { limit: { name: 'rows', maximum: 500 } },
		text: 'Your plan allows 500 (rows).',
	},
	{ code: 'role_forbidden', sent: 1, text: 'role' },
	{ code: 'credential_kind_forbidden', sent: 1 },
	{ code: 'enrichment_already_running', sent: 1, text: 'end it with Run: Cancel' },
	{ code: 'estimate_unavailable', sent: 1, text: 'Remove Highest Cost' },
	{ code: 'run_not_retryable', sent: 1, text: 'use Run: Start' },
	{ code: 'run_not_undoable', sent: 1, text: 'delete them with Row: Delete' },
	{ code: 'not_found', sent: 1, text: 'Check the ID' },
	{ code: 'unknown_route', sent: 1 },
	{ code: 'version_conflict', sent: 1, more: { current_version: 4 }, text: 'version is now 4' },
	{ code: 'unique_conflict', sent: 1, text: 'Use another value' },
	{ code: 'schema_conflict', sent: 1, text: 'Read the fields' },
	{ code: 'enrichment_changed', sent: 1, text: 'Estimate the run again' },
	{ code: 'idempotency_in_progress', sent: 4, more: waiting, text: 'still running' },
	{ code: 'concurrent_run_limit', sent: 4, more: waiting, text: 'one after the other' },
	{ code: 'run_not_retryable', sent: 1 },
	{ code: 'webhook_not_active', sent: 1 },
	{ code: 'idempotency_result_expired', sent: 1, text: 'start a new run' },
	{ code: 'validation_failed', sent: 1 },
	{ code: 'unknown_field', sent: 1 },
	{ code: 'idempotency_key_reused', sent: 1 },
	{ code: 'selection_too_large', sent: 1, text: 'Narrow the filter' },
	{
		code: 'selection_too_large',
		sent: 1,
		more: { limit: { name: 'rows', maximum: 1000 } },
		text: 'One run takes up to 1000 rows.',
	},
	{
		code: 'concurrent_request_limit',
		sent: 4,
		more: { limit: { name: 'concurrent_requests', maximum: 2 } },
		text: 'concurrent_requests: 2',
	},
	{
		code: 'rate_limited',
		sent: 4,
		more: { limit: { name: 'requests_per_minute', maximum: 60 } },
		text: 'requests_per_minute: 60',
	},
	{ code: 'internal_error', sent: 4, text: 'may have been saved' },
	{ code: 'region_unavailable', sent: 4, text: 'may have been saved' },
	{ code: 'temporarily_unavailable', sent: 4, text: 'may have been saved' },
];

const { context } = executeContext();
const node = context.getNode();
const create: ApiRequest = {
	method: 'POST',
	path: '/tables/cfg_1/rows',
	body: { rows: [] },
	idempotencyKey: 'key-1',
	itemIndex: 3,
};

describe('the error table', () => {
	let stub: StubServer;

	beforeEach(async () => {
		stub = await startStub();
	});
	afterEach(async () => await stub.close());

	it.each(TABLE)('$code is sent $sent times', async ({ code, sent, more, text }) => {
		stub.reply(problemReply(code, { detail: 'What happened here.', ...more }));
		const error = await failureOf(apiRequest(executeContext(stub.connection()).context, create));
		expect(stub.requests).toHaveLength(sent);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message: `Title of ${code}.`,
			httpCode: String(ERROR_CODES[code]),
			context: { itemIndex: 3 },
		});
		const { description } = error as NodeApiError;
		expect(description).toContain('What happened here.');
		expect(description).toContain(`Code: ${code}. Request: req_unit.`);
		if (text) expect(description).toContain(text);
	});

	it('asks for a look at the address only when the API does not say why it is closed', async () => {
		const NOT_OPEN =
			'The key is right, but the API is not open to this team yet. Ask Supatable support.';
		const said = async (more: Partial<Problem>) => {
			stub.reply(problemReply('unknown_route', more));
			const { connection } = stub;
			const error = await failureOf(apiRequest(executeContext(connection()).context, create));
			return (error as NodeApiError).description;
		};
		expect(await said({})).toMatch(
			/^Check the API Base URL .* the API is open to your team\. Code/,
		);
		expect(await said({ detail: NOT_OPEN })).toMatch(/^The key is right.*support\. Code: unknown/);
	});

	it.each(['startRun', 'retryRun'])('says that the run of %s may have started', async (id) => {
		stub.reply(problemReply('temporarily_unavailable', {}, 1));
		const path = id === 'startRun' ? '/tables/cfg_1/runs' : '/runs/run_1/retry';
		const request: ApiRequest = { method: 'POST', path, body: {} };
		const error = await failureOf(apiRequest(executeContext(stub.connection()).context, request));
		const text = 'The run may have started. Check Run: Get Many before you repeat this step.';
		expect((error as NodeApiError).description).toContain(text);
	});

	it('explains idempotency_result_expired for both a Request Key and no Request Key', () => {
		const runHint = apiError(node, problem('idempotency_result_expired'), {
			operationId: 'startRun',
		}).description;
		expect(runHint).toContain('With a Request Key, use a new one or remove it');
		expect(runHint).toContain('start a new run');
		expect(runHint).toContain('Without one, execute the workflow again.');

		const importHint = apiError(node, problem('idempotency_result_expired'), {
			operationId: 'createImport',
		}).description;
		expect(importHint).toContain('With a Request Key, use a new one or remove it');
		expect(importHint).toContain('start a new import');
		expect(importHint).toContain('Without one, execute the workflow again.');
	});

	it('has no doubt about a read or a change that was refused', async () => {
		const { context: ctx } = executeContext(stub.connection());
		stub.reply(problemReply('internal_error', { retryable: false }));
		const failed = await failureOf(apiRequest(ctx, { method: 'GET', path: '/me' }));
		stub.reply(problemReply('not_found'));
		const refused = await failureOf(apiRequest(ctx, create));
		for (const error of [failed, refused]) {
			expect((error as NodeApiError).description).not.toContain('may have');
		}
	});
});

it('tells a request that was never sent from one that lost its answer', () => {
	const texts = ['ECONNREFUSED', 'ECONNRESET'].map((code) => {
		const { message, description } = apiError(node, noAnswer(code), { operationId: 'startRun' });
		return `${message}: ${description}`;
	});
	expect(texts[0]).toContain('Supatable could not be reached: There was no connection');
	expect(texts[0]).not.toContain('may have started');
	expect(texts[1]).toContain('Supatable did not answer: The connection ended');
	expect(texts[1]).toContain('may have started');
});

it('says when time ran out before this request could be sent, without claiming doubt or 0 attempts', () => {
	const error = apiError(node, notSentInTime(), { operationId: 'createImport', attempts: 0 });
	expect(error).toMatchObject({ httpCode: null, message: 'The request was not sent' });
	expect(problemOf(error)).toMatchObject({ status: 0, code: OUT_OF_TIME });
	expect(error.description).toContain('The time ran out before this request could be sent.');
	expect(error.description).toContain(`Code: ${OUT_OF_TIME}.`);
	expect(error.description).not.toContain('may have started');
	expect(error.description).not.toContain('Sent 0 times');
});

it.each([
	['updateView', 'version_conflict'],
	['changeLinks', 'version_conflict'],
	['undoRun', 'run_not_undoable'],
	['pauseRun', 'run_not_pausable'],
	['resumeRun', 'run_not_resumable'],
] as [OperationId, ErrorCode][])(
	'warns of a self-conflict on %s %s only when an earlier attempt was lost',
	(operationId, code) => {
		const lost = apiError(node, problem(code), { operationId, attempts: 2, wasLost: true });
		expect(lost.description).toContain(
			'An earlier attempt ended without a clear result and may have made the change. Check it before you repeat this step.',
		);
		const clean = apiError(node, problem(code), { operationId, attempts: 1, wasLost: false });
		expect(clean.description).not.toContain('An earlier attempt ended without a clear result');
	},
);

it('omits "Run this step again soon." on idempotency_in_progress when an earlier try was lost', () => {
	const busy = problem('idempotency_in_progress', { retryable: true });
	const clean = apiError(node, busy, { operationId: 'startRun', attempts: 4, wasLost: false });
	expect(clean.description).toContain('The first request is still running. Run this step again soon.');
	expect(clean.description).not.toContain('may have started');

	const doubtful = apiError(node, busy, { operationId: 'startRun', attempts: 2, wasLost: true });
	expect(doubtful.description).toContain('The first request is still running.');
	expect(doubtful.description).toContain('The run may have started.');
	expect(doubtful.description).not.toContain('Run this step again soon.');
});

it('does not claim nothing was started on import_in_progress when an earlier try was lost', () => {
	const busy = problem('import_in_progress', { retryable: true });
	const clean = apiError(node, busy, { operationId: 'createImport', attempts: 3, wasLost: false });
	expect(clean.description).toContain('Nothing was started');
	expect(clean.description).not.toContain('may have started');

	const doubtful = apiError(node, busy, { operationId: 'createImport', attempts: 2, wasLost: true });
	expect(doubtful.description).toContain('The import may have started.');
	expect(doubtful.description).not.toContain('Nothing was started');
});

describe('the problem', () => {
	it('can be read back from the error, also after n8n wrapped it again', () => {
		const error = apiError(node, problem('not_found'));
		expect(problemOf(error)?.code).toBe('not_found');
		expect(problemOf(new NodeApiError(node, error as never))?.code).toBe('not_found');
		expect(problemOf(new Error('other'))).toBeUndefined();
		expect(problemOf(new NodeApiError(node, { message: 'other' }))).toBeUndefined();
	});

	it.each([
		[404, '<html>Not here</html>', false],
		[503, '', true],
		[429, undefined, true],
		[500, null, true],
		[400, { error: 'bad' }, false],
	])('is made up for an answer %s that is not ours', (status, body, retryable) => {
		const made = readProblem(status, body);
		expect(made).toMatchObject({ status, code: '', retryable });
		expect(apiError(node, made).message).toBe(`Supatable answered with status ${status}`);
	});

	it('is read from text and an unknown code is treated by its status', () => {
		const body = JSON.stringify({ ...problem('internal_error'), code: 'brand_new', status: 418 });
		expect(readProblem(418, body)).toMatchObject({ code: 'brand_new', status: 418 });
	});

	it('ignores a non-array errors field so row error extraction does not throw', () => {
		for (const errors of ['unexpected', { message: 'proxy' }, 42]) {
			const made = readProblem(422, { code: 'validation_failed', errors });
			expect(made.errors).toBeUndefined();
			expect(entriesByRow(made).size).toBe(0);
			expect(problemOf(apiError(node, made))?.code).toBe('validation_failed');
		}
	});
});
