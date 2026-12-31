import { describe, expect, it } from 'vitest';
import { hintAtTimeout } from '../../../nodes/Supatable/actions/run/started';
import type { Run } from '../../../nodes/Supatable/generated/contract';
import { executeContext } from '../../helpers/index.mts';

const runOf = (more: Partial<Run> & { id: string }): Run =>
	({
		status: 'failed',
		status_reason: 'run_timeout',
		status_message: null,
		trigger: 'manual',
		started_by_me: true,
		enrichment_id: 'flow_1',
		enrichment_name: 'Enrich',
		table_id: 'cfg_1',
		branch_id: 'br_1',
		field_ids: [],
		rows_total: 10,
		rows_processed: 4,
		error_count: 0,
		created_at: '2026-12-24T00:00:00Z',
		started_at: '2026-12-24T00:00:01Z',
		completed_at: '2026-12-24T00:01:00Z',
		progress_at: '2026-12-24T00:01:00Z',
		pause_requested_at: null,
		pause_expires_at: null,
		poll_after_seconds: null,
		...more,
	}) as Run;

function hintsFor(runs: readonly Run[]): string[] {
	const hints: string[] = [];
	const { context } = executeContext({ hints });
	hintAtTimeout(context, runs);
	return hints;
}

describe('hintAtTimeout', () => {
	it('keeps the row advice for runs with a row total', () => {
		const hints = hintsFor([runOf({ id: 'run_rows', rows_total: 10 })]);
		expect(hints).toHaveLength(1);
		expect(hints[0]).toContain('Failed at the Run timeout: run_rows.');
		expect(hints[0]).toContain(
			'Open the run in Supatable and select Resume, and it goes on with the rows that are left.',
		);
		expect(hints[0]).toContain('Run: Start on the rows that still have no value.');
		expect(hints[0]).toContain('Run: Retry with All Rows runs and pays every row again.');
		expect(hints[0]).not.toContain('No Rows');
	});

	it('gives No Rows advice and omits Retry advice when rows_total is null', () => {
		const hints = hintsFor([runOf({ id: 'run_gen', rows_total: null })]);
		expect(hints).toHaveLength(1);
		expect(hints[0]).toContain('Failed at the Run timeout: run_gen.');
		expect(hints[0]).toContain('Run: Resume takes only paused runs.');
		expect(hints[0]).toContain(
			'Open the run in Supatable and select Resume, or start the enrichment again with Run: Start and No Rows.',
		);
		expect(hints[0]).toContain('longer Run timeout');
		expect(hints[0]).not.toContain('no value');
		expect(hints[0]).not.toContain('rows that are left');
		expect(hints[0]).not.toContain('Run: Retry');
	});

	it('gives each kind its own hint when both appear together', () => {
		const hints = hintsFor([
			runOf({ id: 'run_rows', rows_total: 10 }),
			runOf({ id: 'run_gen', rows_total: null }),
			runOf({ id: 'run_rows', rows_total: 10 }),
		]);
		expect(hints).toHaveLength(2);
		expect(hints[0]).toContain('Failed at the Run timeout: run_rows.');
		expect(hints[0]).toContain('Run: Retry with All Rows');
		expect(hints[0]).not.toContain('run_gen');
		expect(hints[0]).not.toContain('No Rows');

		expect(hints[1]).toContain('Failed at the Run timeout: run_gen.');
		expect(hints[1]).toContain('Run: Start and No Rows.');
		expect(hints[1]).not.toContain('run_rows');
		expect(hints[1]).not.toContain('Run: Retry');
	});

	it('keeps the present text when rows_total is missing in a reduced output', () => {
		const reduced = { id: 'run_short', status: 'failed', status_reason: 'run_timeout' } as Run;
		const hints = hintsFor([reduced]);
		expect(hints).toHaveLength(1);
		expect(hints[0]).toContain('Failed at the Run timeout: run_short.');
		expect(hints[0]).toContain('Run: Start on the rows that still have no value.');
		expect(hints[0]).toContain('Run: Retry with All Rows');
		expect(hints[0]).not.toContain('No Rows');
	});

	it('emits no hint for runs that did not fail from run_timeout', () => {
		const hints = hintsFor([
			runOf({ id: 'run_1', status: 'paused', status_reason: 'run_timeout' }),
			runOf({ id: 'run_2', status: 'failed', status_reason: 'step_failed' }),
			runOf({ id: 'run_3', status: 'completed', status_reason: null }),
		]);
		expect(hints).toEqual([]);
	});
});
