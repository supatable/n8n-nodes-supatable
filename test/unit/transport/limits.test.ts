import { afterEach, beforeEach, expect, it } from 'vitest';
import { getLimits } from '../../../nodes/Supatable/transport';
import {
	executeContext,
	failureOf,
	problemReply,
	startStub,
	TEST_KEY,
	type StubServer,
} from '../../helpers/index.mts';

let stub: StubServer;

beforeEach(async () => {
	stub = await startStub();
});
afterEach(async () => await stub.close());

it('reads the limits once in an execution, also when chunks ask at the same moment', async () => {
	stub.reply({ body: { limits: { rows_per_write: 10 } } });
	const { context } = executeContext(stub.connection());
	const answers = await Promise.all([getLimits(context), getLimits(context)]);
	expect([...answers, await getLimits(context)]).toEqual(Array(3).fill({ rows_per_write: 10 }));
	expect(stub.requests.map((item) => item.path)).toEqual(['/me']);
});

it('reads them again in the next execution, because the plan can change', async () => {
	stub.reply(
		{ body: { limits: { rows_per_write: 10 } } },
		{ body: { limits: { rows_per_write: 20 } } },
	);
	const first = executeContext({ ...stub.connection(), executionId: 'execution-1' });
	const second = executeContext({ ...stub.connection(), executionId: 'execution-2' });
	expect(await getLimits(first.context)).toEqual({ rows_per_write: 10 });
	expect(await getLimits(second.context)).toEqual({ rows_per_write: 20 });
});

it('reuses the limits across loop turns of the same execution and node', async () => {
	stub.reply({ body: { limits: { rows_per_write: 10 } } });
	const first = executeContext({ ...stub.connection(), executionId: 'loop-1', runIndex: 0 });
	const second = executeContext({ ...stub.connection(), executionId: 'loop-1', runIndex: 1 });
	expect(await getLimits(first.context)).toEqual({ rows_per_write: 10 });
	expect(await getLimits(second.context)).toEqual({ rows_per_write: 10 });
	expect(stub.requests.map((item) => item.path)).toEqual(['/me']);
});

it('reads limits again when the same execution and node use another credential', async () => {
	stub.reply(
		{ body: { limits: { rows_per_write: 10 } } },
		{ body: { limits: { rows_per_write: 50 } } },
	);
	const first = executeContext({ ...stub.connection(), executionId: 'loop-cred', runIndex: 0 });
	const second = executeContext({
		...stub.connection({ apiKey: TEST_KEY.replace('UnitTestKey1', 'UnitTestKey2') }),
		executionId: 'loop-cred',
		runIndex: 1,
	});
	expect(await getLimits(first.context)).toEqual({ rows_per_write: 10 });
	expect(await getLimits(second.context)).toEqual({ rows_per_write: 50 });
	expect(stub.requests.map((item) => item.path)).toEqual(['/me', '/me']);
});

it('keeps the execution cache bounded', async () => {
	stub.reply({ body: { limits: { rows_per_write: 10 } } });
	for (let index = 0; index < 65; index += 1) {
		const { context } = executeContext({ ...stub.connection(), executionId: `exec-${index}` });
		await getLimits(context);
	}
	const again = executeContext({ ...stub.connection(), executionId: 'exec-0' });
	await getLimits(again.context);
	expect(stub.requests).toHaveLength(66);
});

it('does not keep a failure', async () => {
	stub.reply(problemReply('invalid_credential'), { body: { limits: { rows_per_write: 10 } } });
	const { context } = executeContext(stub.connection());
	await failureOf(getLimits(context));
	expect(await getLimits(context)).toEqual({ rows_per_write: 10 });
});
