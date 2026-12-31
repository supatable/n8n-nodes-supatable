import { afterEach, beforeEach, vi } from 'vitest';
import { resetClock } from './clock.mts';

vi.mock('n8n-workflow', async (importOriginal) => {
	const { sleep } = await import('./clock.mts');
	return {
		...(await importOriginal<typeof import('n8n-workflow')>()),
		sleep,
	};
});

async function clearLimits(): Promise<void> {
	const { resetLimits } = await import('../../nodes/Supatable/transport/limits');
	resetLimits();
}

beforeEach(async () => {
	resetClock();
	await clearLimits();
	vi.useFakeTimers({ toFake: ['Date'] });
});

afterEach(async () => {
	resetClock();
	vi.useRealTimers();
	await clearLimits();
});
