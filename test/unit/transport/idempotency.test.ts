import { describe, expect, it } from 'vitest';
import { idempotencyKey } from '../../../nodes/Supatable/transport';
import { type ExecuteOptions, executeContext } from '../../helpers/index.mts';

const body = { rows: [{ fields: { Name: 'One' } }] };
const keyOf = (options: ExecuteOptions = {}, operation = 'row.create', chunk = 0, sent = body) =>
	idempotencyKey(executeContext(options).context, operation, chunk, sent);

describe('the idempotency key', () => {
	it('is the same when n8n repeats the node in one execution', () => {
		expect(keyOf()).toBe(keyOf());
		expect(keyOf()).toMatch(/^[0-9a-f]{64}$/);
	});

	it.each([
		['execution', keyOf({ executionId: 'execution-2' })],
		['node', keyOf({ node: { id: 'another-node' } })],
		['turn of a loop', keyOf({ runIndex: 1 })],
		['operation', keyOf({}, 'row.upsert')],
		['chunk', keyOf({}, 'row.create', 1)],
		['content', keyOf({}, 'row.create', 0, { rows: [] })],
	])('is another one for another %s', (_name, key) => {
		expect(key).not.toBe(keyOf());
	});

	it('exists for a call without a body', () => {
		const { context } = executeContext();
		expect(idempotencyKey(context, 'run.retry', 0, undefined)).toMatch(/^[0-9a-f]{64}$/);
	});
});
