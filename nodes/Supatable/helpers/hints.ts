import type { ErrorCode, OperationId, Problem } from '../generated/contract';
import { OPERATIONS } from '../generated/contract';

const HINTS: Partial<
	Record<ErrorCode, (problem: Problem, id?: OperationId, wasLost?: boolean) => string>
> = {
	invalid_credential: () =>
		'Check the API key in the credential. It may be wrong, expired or revoked, its owner may have left the team, or it belongs to another region than the API Base URL.',
	expired_credential: () => 'Create a new API key in Supatable and put it into the credential.',
	insufficient_credits: ({ meter }) =>
		`The balance ${meter ?? 'of credits'} is too low. Check it in Supatable or with Usage: Get.`,
	estimate_exceeded: ({ meter }) =>
		`Raise the highest cost of this step or choose fewer rows.${meter ? ` Balance: ${meter}.` : ''}`,
	missing_scope: ({ required_scope: scope }, id) => {
		const base = `The API key needs the scope ${scope ?? 'for this step'}. Create a key that has it and put it into the credential.`;
		if (id === 'upsertRows' && scope === 'rows:read') {
			return `${base} Or match on a single key field or the Row ID, which needs only rows:write.`;
		}
		return base;
	},
	role_forbidden: roleHint,
	plan_limit_reached: planLimitHint,
	not_found: (_, id) =>
		id === 'listImportRows' || id === 'getImport'
			? 'Check the ID. The import may belong to another team, have been started in the console, or be gone because its table or branch was removed for good.'
			: 'Check the ID. It may be deleted or belong to another team.',
	/** With a detail the server has said already that the address is right and the API is not open. */
	unknown_route: ({ detail }) =>
		detail
			? ''
			: 'Check the API Base URL in the credential. If it is right, ask Supatable whether the API is open to your team.',
	version_conflict: versionHint,
	unique_conflict: (_, id) =>
		id === 'restoreRows'
			? 'Change or delete the row that has this value now, then restore this one.'
			: 'Use another value, or change the row that has it with Create or Update.',
	multiple_matches: () =>
		'Nothing was changed. Match on one more field, or on a key field, so that only one row fits.',
	match_needs_key: () =>
		'The table is too large to compare other fields. Match on a key field, or on the Row ID.',
	field_not_a_key: (_, id) =>
		id === 'createImport'
			? 'An import can match only on a key field.'
			: 'Match on a single key field of any type, or on up to 3 fields of type Text, URL, Number, Date, Date and Time or Select.',
	schema_conflict: () => 'Read the fields of the table again and repeat the change.',
	validation_failed: rowsHint,
	enrichment_already_running: (_, id) =>
		id === 'resumeRun'
			? 'This run stays paused, because its enrichment has one run at a time. Resume it when the other run has ended, or end the other one with Run: Cancel.'
			: 'Nothing was started. An enrichment that adds new rows has one run at a time, and a paused run counts too. Run this step again when that run has ended, or end it with Run: Cancel.',
	estimate_unavailable: () =>
		'Nothing was started. Remove Highest Cost, or the balance without an estimate, from this step. Run: Estimate shows what is known before the run.',
	run_not_retryable: () =>
		'Only an ended run of one enrichment on chosen rows can be repeated, and Failed Rows Only needs a row that failed. To repeat a run that added new rows, use Run: Start.',
	temporarily_unavailable: (_, id) =>
		id === 'pauseRun' || id === 'cancelRun'
			? 'The run may be resuming at this moment. Run this step again soon.'
			: '',
	enrichment_changed: () => 'Estimate the run again and use the new mapping revision.',
	idempotency_in_progress: (_, _id, wasLost) =>
		wasLost
			? 'The first request is still running.'
			: 'The first request is still running. Run this step again soon.',
	concurrent_run_limit: ({ limit }) =>
		limit?.name === 'imports_at_once'
			? 'Your team has as many imports at the same time as its plan allows. Start this one when another has ended.'
			: 'Your team has as many runs at the same time as its plan allows. Start the runs one after the other.',
	run_not_pausable: () => 'Only a run that is running can be paused. To stop it, use Run: Cancel.',
	run_not_resumable: () =>
		'This step takes only a paused run before its pause_expires_at, and not one whose enrichment was deleted. If the run has failed, open it in Supatable and select Resume, and it goes on with the rows that are left. Run: Retry starts a new run: with All Rows it uses credits for every row again.',
	run_not_undoable: () =>
		'Only a run that has ended and changed rows can be undone. Read it with Run: Get. Rows that a run added stay in the table: delete them with Row: Delete.',
	import_in_progress: (_, _id, wasLost) =>
		wasLost
			? 'A table branch takes one import at a time, also one from the console.'
			: 'A table branch takes one import at a time, also one from the console. Nothing was started. Run this step again when the other import has ended. With Wait for the End the step waits for it, up to Longest Wait.',
	import_results_expired: () => 'Import: Get still gives the counts of this import.',
	field_in_use: () => 'Nothing was deleted. Remove the field there first.',
	impact_changed: (_, id) => {
		if (id === 'deleteWorkbook') {
			return 'Nothing was deleted. The tables or reports of the workbook changed. Look at it, then run this step again if it should still go.';
		}
		if (id === 'deleteField') {
			return 'Nothing was deleted. Something else uses it now, or it was empty and has values now. Look at it, then run this step again if it should still go.';
		}
		return 'Nothing was deleted. Something else uses it now, it was empty and is not any more, or a run is active now when none was. Look at it, then run this step again if it should still go.';
	},
	table_too_large: tooLargeHint,
	impact_not_confirmed: () => 'Nothing was deleted. Run this step again.',
	link_limit_reached: () =>
		'Remove the old link first, or choose Set All Links to put the new one in its place.',
	selection_too_large: ({ limit }) =>
		`${limit ? `One run takes up to ${limit.maximum} rows. ` : ''}Narrow the filter, or start several runs.`,
	idempotency_result_expired: (_, id) => {
		const what = id === 'createImport' ? 'import' : 'run';
		return `With a Request Key, use a new one or remove it, then execute the workflow again to start a new ${what}. Without one, execute the workflow again.`;
	},
	rate_limited: speedHint,
	concurrent_request_limit: speedHint,
};

/** The form offers rows for every enrichment, and only the API knows which ones take them. */
function rowsHint({ errors = [] }: Problem, id?: OperationId): string {
	const codes = errors.map(({ code }) => code);
	const isEstimate = id === 'estimateRun';
	const prefix = isEstimate ? '' : 'Nothing was started. ';
	if (codes.includes('enrichment.takes_no_rows')) {
		return `${prefix}Choose No Rows in Rows By, because this enrichment finds its rows itself and adds them to the table.`;
	}
	if (!codes.includes('rows.missing')) return '';
	const choices = isEstimate
		? 'Number of Rows, Row IDs or View or Filter'
		: 'Row IDs or View or Filter';
	return `${prefix}Choose ${choices} in Rows By. No Rows is only for an enrichment that adds new rows.`;
}

/** Rows and views have versions of their own, and each is read again in another way. */
function versionHint({ current_version: version }: Problem, id?: OperationId): string {
	const isView = id === 'updateView' || id === 'deleteView';
	const again = isView
		? 'Read the view again with Table: Get and Include Views before you change it.'
		: 'Read the row again before you change it.';
	if (version === undefined) return again;
	return `${again} Its ${isView ? 'revision' : 'version'} is now ${version}.`;
}

/** The API names its own calls as the way out, and here they are steps. */
function tooLargeHint(_: Problem, id?: OperationId): string {
	if (id === 'restoreTable') return 'Nothing was restored, and another try ends the same way.';
	const first =
		id === 'deleteWorkbook'
			? 'Delete its large tables one by one with Table: Delete first.'
			: 'Delete rows with Row: Delete first. They do not come back with the table.';
	return `Nothing was deleted, and another try ends the same way. ${first}`;
}

function roleHint(_: Problem, id?: OperationId): string {
	const isWebhook = id !== undefined && OPERATIONS[id]?.scope === 'webhooks:manage';
	const needed = isWebhook
		? ' The role must allow creating and editing notification destinations.'
		: '';
	return `The API key acts for a person whose role in the team does not allow this.${needed} Ask a team admin to change the role, or put a key of a person whose role allows it into the credential.`;
}

function planLimitHint({ limit }: Problem): string {
	if (limit?.name === 'webhooks') {
		return 'Your team has reached its number of active webhooks. Stop one in Supatable, or turn off another workflow.';
	}
	if (limit?.name === 'stored_webhooks') {
		return 'Your team has too many webhooks, stopped ones included. Delete the ones you do not need in Supatable.';
	}
	return limit
		? `Your plan allows ${limit.maximum} (${limit.name}).`
		: 'Your team has reached a limit of its plan.';
}

function speedHint({ limit }: Problem): string {
	const which = limit ? ` (${limit.name}: ${limit.maximum})` : '';
	return `All keys of your team share this limit${which}. Run fewer workflows at the same time.`;
}

/** What a person can do about an error, empty when the text of the API says it all. */
export const hintOf = (problem: Problem, id?: OperationId, wasLost = false): string =>
	HINTS[problem.code as ErrorCode]?.(problem, id, wasLost) ?? '';
