import { describe, expect, it } from 'vitest';
import { apiError } from '../../../nodes/Supatable/helpers/errors';
import { hintOf } from '../../../nodes/Supatable/helpers/hints';
import { executeContext, problem } from '../../helpers/index.mts';

const { context } = executeContext();
const node = context.getNode();

const validation = (code: string) =>
	problem('validation_failed', {
		errors: [{ code, detail: 'Rows do not match this enrichment.' }],
	});

describe('rowsHint', () => {
	it('keeps the startRun wording for both row validation errors', () => {
		const takesNoRows = hintOf(validation('enrichment.takes_no_rows'), 'startRun');
		expect(takesNoRows).toBe(
			'Nothing was started. Choose No Rows in Rows By, because this enrichment finds its rows itself and adds them to the table.',
		);

		const missing = hintOf(validation('rows.missing'), 'startRun');
		expect(missing).toBe(
			'Nothing was started. Choose Row IDs or View or Filter in Rows By. No Rows is only for an enrichment that adds new rows.',
		);
		expect(missing).not.toContain('Number of Rows');
	});

	it('leaves out "Nothing was started." and names Number of Rows for estimateRun', () => {
		const takesNoRows = hintOf(validation('enrichment.takes_no_rows'), 'estimateRun');
		expect(takesNoRows).toBe(
			'Choose No Rows in Rows By, because this enrichment finds its rows itself and adds them to the table.',
		);
		expect(takesNoRows).not.toContain('Nothing was started');

		const missing = hintOf(validation('rows.missing'), 'estimateRun');
		expect(missing).toBe(
			'Choose Number of Rows, Row IDs or View or Filter in Rows By. No Rows is only for an enrichment that adds new rows.',
		);
		expect(missing).not.toContain('Nothing was started');

		const error = apiError(node, validation('rows.missing'), { operationId: 'estimateRun' });
		expect(error.description).toContain('Number of Rows');
		expect(error.description).not.toContain('Nothing was started');
	});

	it('returns an empty hint for other validation_failed errors', () => {
		expect(hintOf(validation('field.invalid'), 'startRun')).toBe('');
		expect(hintOf(validation('field.invalid'), 'estimateRun')).toBe('');
		expect(hintOf(problem('validation_failed'), 'estimateRun')).toBe('');
	});
});

describe('role_forbidden', () => {
	it('says what to do next for general operations', () => {
		const hint = hintOf(problem('role_forbidden'), 'createRows');
		expect(hint).toContain('Ask a team admin to change the role');
		expect(hint).toContain('put a key of a person whose role allows it into the credential');
		expect(hint).not.toContain('notification destinations');
		expect(hintOf(problem('role_forbidden'))).toBe(hint);
	});

	it.each(['listWebhooks', 'createWebhook', 'updateWebhook', 'deleteWebhook', 'rotateWebhookSecret'] as const)(
		'also names notification destinations for webhook operation %s',
		(operationId) => {
			const hint = hintOf(problem('role_forbidden'), operationId);
			expect(hint).toContain('creating and editing notification destinations');
			expect(hint).toContain('Ask a team admin to change the role');
			expect(hint).toContain('credential');
		},
	);
});
