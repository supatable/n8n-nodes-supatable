import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { branch, fieldKeys, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import type { RowInput, RowStatus } from '../../generated/contract';
import type { Outcome, RowEntry } from '../../helpers/batch';
import { eachItem } from '../../helpers/batch';
import { mapRow } from '../../helpers/mapping';
import { readRequestKey, sharedKeyError } from '../../helpers/requestKeys';
import { requestKey } from '../run/inputs';
import type { OperationHandler } from '../types';
import { columns, ignoreFields, optionsWith, statusOption, typecast } from './descriptions';
import { ignoredFields, writeRows, writeTarget } from './write';

export const description: INodeProperties[] = showFor(
	'row',
	['create'],
	[
		tableLocator,
		columns('create'),
		optionsWith([
			branch,
			fieldKeys,
			ignoreFields,
			{
				...requestKey,
				description:
					'A value that is unique for this row, such as the ID of an order. For 24 hours the same key does not create the row again, also in another execution. Rows with different keys are sent one by one. Without it only Retry On Fail is protected. Up to 255 characters.',
			},
			statusOption({
				displayName: 'Status',
				name: 'status',
				description: 'The status of the new row. Without it the table decides.',
			}),
			typecast,
		]),
	],
);

type Read = Outcome<RowEntry<RowInput>[]>;

/** One key for rows with different settings would write the first ones and refuse the others. */
function refuseSharedKeys(ctx: IExecuteFunctions, read: readonly Read[]): Read[] {
	const targets = new Map<string, Set<string>>();
	for (const { target } of read.flatMap((outcome) => ('error' in outcome ? [] : outcome.result))) {
		if (target.requestKey === undefined) continue;
		const known = targets.get(target.requestKey) ?? new Set();
		targets.set(target.requestKey, known.add(JSON.stringify(target)));
	}
	return read.map((outcome) => {
		const key = 'error' in outcome ? undefined : outcome.result[0].target.requestKey;
		if (key === undefined || targets.get(key)?.size === 1) return outcome;
		const { itemIndex } = outcome;
		const error = sharedKeyError(ctx, key, itemIndex, 'request');
		if (!ctx.continueOnFail()) throw error;
		return { itemIndex, error };
	});
}

export const execute: OperationHandler = async function () {
	const read = await eachItem(this, (itemIndex) => {
		const ignored = ignoredFields(this, itemIndex);
		const { fields } = mapRow(this, itemIndex, { operation: 'create', ignoreFields: ignored });
		const status = this.getNodeParameter('options.status', itemIndex, '') as RowStatus | '';
		const row: RowInput = { fields, ...(status && { status }) };
		const target = writeTarget(this, itemIndex, { method: 'POST' });
		const ownKey = readRequestKey(this, itemIndex);
		if (ownKey !== undefined) target.requestKey = ownKey;
		return [{ itemIndex, row, target }];
	});
	return await writeRows(this, 'row.create', refuseSharedKeys(this, read));
};
