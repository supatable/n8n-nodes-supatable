import type { INodeParameters } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execute as deleteWorkbook } from '../../../nodes/Supatable/actions/workbook/delete.operation';
import type { StubServer } from '../../helpers/index.mts';
import { executeContext, failureOf, startStub } from '../../helpers/index.mts';

let api: StubServer;

beforeEach(async () => {
	api = await startStub();
});
afterEach(async () => await api.close());

async function runDelete(parameters: INodeParameters[], continueOnFail = false) {
	const items = parameters.map(() => ({ json: {} }));
	const { context } = executeContext({ ...api.connection(), items, parameters, continueOnFail });
	return await deleteWorkbook.call(context, items);
}

const dryRunReply = (rows: number | null, activeRuns: number | null) => ({
	body: {
		deleted: false,
		impact: { rows, active_runs: activeRuns, workbook_restorable: false },
		impact_token: 'imp1.token',
	},
});

const deletedReply = () => ({
	body: {
		deleted: true,
		impact: { rows: null, active_runs: null, workbook_restorable: false },
		impact_token: null,
	},
});

const workbook = (workbookId: string, more: INodeParameters = {}): INodeParameters => ({
	workbookId,
	confirmed: true,
	...more,
});

const counted = (workbookId: string, more: INodeParameters = {}): INodeParameters =>
	workbook(workbookId, { options: { countContent: true }, ...more });

describe('confirmedDelete for workbooks', () => {
	it.each([
		['uncounted first', [workbook('wbk_1'), counted('wbk_1')]],
		['counted first', [counted('wbk_1'), workbook('wbk_1')]],
	])('counts and deletes once when one item asks for the count (%s)', async (_name, sets) => {
		api.reply(dryRunReply(42, 1), deletedReply());
		const outputs = await runDelete(sets);
		expect(api.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
			'DELETE /workbooks/wbk_1?dry_run=true&count_content=true',
			'DELETE /workbooks/wbk_1?impact_token=imp1.token',
		]);
		expect(outputs).toHaveLength(2);
		expect(outputs[0]?.json).toEqual({
			id: 'wbk_1',
			deleted: true,
			impact: { rows: 42, active_runs: 1, workbook_restorable: false },
			impact_token: null,
		});
		expect(outputs[1]?.json).toEqual(outputs[0]?.json);
		expect(outputs[0]?.json).not.toBe(outputs[1]?.json);
		expect(outputs.map(({ pairedItem }) => pairedItem)).toEqual([{ item: 0 }, { item: 1 }]);
	});

	it('does not count when no item asks for it, and keeps different workbooks apart', async () => {
		api.reply(dryRunReply(null, null), deletedReply(), dryRunReply(15, 0), deletedReply());
		const outputs = await runDelete([workbook('wbk_1'), workbook('wbk_1'), counted('wbk_2')]);
		expect(api.requests.map(({ path }) => path)).toEqual([
			'/workbooks/wbk_1?dry_run=true',
			'/workbooks/wbk_1?impact_token=imp1.token',
			'/workbooks/wbk_2?dry_run=true&count_content=true',
			'/workbooks/wbk_2?impact_token=imp1.token',
		]);
		expect(outputs[0]?.json.impact).toMatchObject({ rows: null, active_runs: null });
		expect(outputs[1]?.json.impact).toMatchObject({ rows: null, active_runs: null });
		expect(outputs[2]?.json.impact).toMatchObject({ rows: 15, active_runs: 0 });
	});

	it('refuses an unconfirmed item alone and ignores its count option under Continue On Fail', async () => {
		api.reply(dryRunReply(null, null), deletedReply());
		const unconfirmed = counted('wbk_1', { confirmed: false });
		const outputs = await runDelete([unconfirmed, workbook('wbk_1')], true);
		expect(api.requests.map(({ path }) => path)).toEqual([
			'/workbooks/wbk_1?dry_run=true',
			'/workbooks/wbk_1?impact_token=imp1.token',
		]);
		expect(outputs[0]?.json).toMatchObject({
			error: 'This step deletes data and was not confirmed',
			message: expect.stringContaining('Nothing was deleted'),
		});
		expect(outputs[1]?.json).toMatchObject({
			id: 'wbk_1',
			deleted: true,
			impact: { rows: null, active_runs: null },
		});
		expect(outputs.map(({ pairedItem }) => pairedItem)).toEqual([{ item: 0 }, { item: 1 }]);
	});

	it('deletes nothing when any item is unconfirmed and Continue On Fail is off', async () => {
		const error = await failureOf(
			runDelete([workbook('wbk_1'), workbook('wbk_2', { confirmed: false })]),
		);
		expect(error.message).toBe('This step deletes data and was not confirmed');
		expect(api.requests).toEqual([]);
	});

	it('lets valid items succeed when another item is wrong under Continue On Fail', async () => {
		api.reply(dryRunReply(8, 0), deletedReply());
		const outputs = await runDelete([workbook(''), workbook('wbk_1'), counted('wbk_1')], true);
		expect(api.requests.map(({ path }) => path)).toEqual([
			'/workbooks/wbk_1?dry_run=true&count_content=true',
			'/workbooks/wbk_1?impact_token=imp1.token',
		]);
		expect(outputs[0]?.json).toMatchObject({ error: 'No workbook is chosen' });
		expect(outputs[1]?.json).toMatchObject({ id: 'wbk_1', deleted: true, impact: { rows: 8 } });
		expect(outputs[2]?.json).toEqual(outputs[1]?.json);
	});
});
