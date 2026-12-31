import { NodeOperationError, sleep as n8nSleep } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getLimits } from '../../../nodes/Supatable/transport';
import { bindClock, sleep as clockSleep } from '../../helpers/clock.mts';
import { executeContext, pauses, startStub, type StubServer } from '../../helpers/index.mts';

describe('test setup', () => {
	it('replaces n8n-workflow sleep with the shared clock module while keeping other exports', async () => {
		expect(n8nSleep).toBe(clockSleep);
		expect(typeof NodeOperationError).toBe('function');

		const moved: number[] = [];
		bindClock((ms) => {
			moved.push(ms);
			return Promise.resolve();
		});
		const before = Date.now();
		await n8nSleep(1_500);

		expect(pauses()).toEqual([1_500]);
		expect(moved).toEqual([1_500]);
		expect(Date.now() - before).toBe(1_500);
	});

	describe('limits reset between tests', () => {
		let stub: StubServer;
		const sharedExecution = { executionId: 'setup-reset-execution' };

		beforeEach(async () => {
			stub = await startStub();
		});
		afterEach(async () => await stub.close());

		it('populates the execution limits cache in one test', async () => {
			stub.reply({ body: { limits: { rows_per_write: 11 } } });
			const { context } = executeContext({ ...stub.connection(), ...sharedExecution });
			expect(await getLimits(context)).toEqual({ rows_per_write: 11 });
			expect(stub.requests.map((item) => item.path)).toEqual(['/me']);
		});

		it('clears the execution limits cache before the next test with the same execution ID', async () => {
			stub.reply({ body: { limits: { rows_per_write: 22 } } });
			const { context } = executeContext({ ...stub.connection(), ...sharedExecution });
			expect(await getLimits(context)).toEqual({ rows_per_write: 22 });
			expect(stub.requests.map((item) => item.path)).toEqual(['/me']);
		});
	});
});
