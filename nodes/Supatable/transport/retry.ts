import type { Problem } from '../generated/contract';

export const MAX_REPEATS = 3;
export const MAX_WAIT_SECONDS = 60;

/** Milliseconds between two tries of a step that waits for longer. */
const LONG_PAUSE = 10_000;

const isSeconds = (value: unknown): value is string | number =>
	(typeof value === 'string' || typeof value === 'number') && /^\d+$/.test(String(value));

/** Seconds from `Retry-After`, otherwise 1, 2 and 4 seconds. */
function secondsBefore(repeat: number, retryAfter: unknown): number {
	return isSeconds(retryAfter) ? Math.max(1, Number(retryAfter)) : 2 ** (repeat - 1);
}

/**
 * Milliseconds to wait before a repeat, or null when there is none: not worth it, not safe, already
 * repeated 3 times, or the API asks for a longer pause than a step should take.
 */
export function pauseBefore(
	repeat: number,
	problem: Problem,
	{
		isSafe,
		retryAfter,
		left,
		maxPauseMs = MAX_WAIT_SECONDS * 1000,
	}: { isSafe: boolean; retryAfter: unknown; left?: number; maxPauseMs?: number },
): number | null {
	if (!problem.retryable || !isSafe || repeat > MAX_REPEATS) return null;
	if (left !== undefined && left <= 0) return null;
	const ms = secondsBefore(repeat, retryAfter) * 1000;
	if (ms > maxPauseMs) return null;
	return left !== undefined && ms >= left ? null : ms;
}

/**
 * Pause for a condition with its own patience budget. Every retry counts against `left`, and a
 * pause that would leave no time for the next request returns null.
 */
export function patientPause(
	repeat: number,
	problem: Problem,
	{ isSafe, retryAfter, left }: { isSafe: boolean; retryAfter: unknown; left: number },
): number | null {
	if (!problem.retryable || !isSafe || left <= 0) return null;
	if (isSeconds(retryAfter)) {
		const seconds = Math.max(1, Number(retryAfter));
		const ms = seconds * 1000;
		return seconds > MAX_WAIT_SECONDS || ms >= left ? null : ms;
	}
	const wanted = repeat <= MAX_REPEATS ? 2 ** (repeat - 1) * 1000 : LONG_PAUSE;
	return wanted >= left ? null : wanted;
}
