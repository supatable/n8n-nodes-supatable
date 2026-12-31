import { vi } from 'vitest';

type Advance = (ms: number) => Promise<void>;

const state = {
	generation: 0,
	now: 0,
	advance: undefined as Advance | undefined,
	pauses: [] as number[],
};

/** Stands in for `sleep` of n8n-workflow in every test. It moves the bound clock and returns at once. */
export async function sleep(ms: number): Promise<void> {
	const { generation } = state;
	state.pauses.push(ms);
	const until = state.now + ms;
	// Gives other open requests a moment, as a real pause would.
	await new Promise<void>((resolve) => setImmediate(resolve));
	if (generation !== state.generation) return;
	if (until <= state.now) return;
	const step = until - state.now;
	state.now = until;
	if (vi.isFakeTimers()) vi.setSystemTime(Date.now() + step);
	await state.advance?.(step);
}

/** Every pause since the last reset, in milliseconds. */
export const pauses = (): readonly number[] => state.pauses;

/** Two pauses at the same time move the clock once, as they would in reality. */
export function bindClock(advance: Advance | undefined): void {
	state.advance = advance;
}

export function resetClock(): void {
	state.generation += 1;
	state.now = 0;
	state.pauses = [];
	state.advance = undefined;
}
