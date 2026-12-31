import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { choiceOf } from '../../descriptions/choice';
import { branch, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { tableIdOf } from '../../descriptions/read';
import type { ImportCreate, RowStatus } from '../../generated/contract';
import { eachItem, errorItem, limitsOr, nodeError, resultsOf } from '../../helpers/batch';
import { mapRow } from '../../helpers/mapping';
import { apiPath } from '../../transport';
import { ignoreFields, mapper, optionsWith, statusOption, typecast } from '../row/descriptions';
import { branchQuery } from '../row/read';
import { ignoredFields } from '../row/write';
import { requestKey } from '../run/inputs';
import { chunkKey, readRequestKey, sharedKeyError } from '../../helpers/requestKeys';
import type { OperationHandler } from '../types';
import { hintAtFailures, hintAtOpenImports } from './hints';
import type { ImportEntry, ImportPart, Waiting } from './parts';
import { cutGroup, importGroups, sharedImportKeys } from './parts';
import { ImportSender } from './sender';

const MAX_WAIT = 300;
const IMPORT_MODES = ['create', 'upsert'] as const;

const importRequestKey: INodeProperties = {
	...requestKey,
	placeholder: 'e.g. file-2026-01',
	description:
		'A value that is unique for this import, such as the ID of a file or event. The same key gives the same import for 24 hours and never starts a second one, also in another execution. Without it only Retry On Fail is protected. Up to 255 characters.',
};

export const description: INodeProperties[] = showFor(
	'import',
	['start'],
	[
		tableLocator,
		{
			displayName: 'Mode',
			name: 'mode',
			type: 'options',
			options: [
				{ name: 'Create', value: 'create', description: 'Create a row for each input item' },
				{
					name: 'Create or Update',
					value: 'upsert',
					description: 'Create a new row, or update the current one if it already exists (upsert)',
				},
			],
			default: 'create',
			description:
				'What to do with the input items. Each item is one row, and the rows go into one import of up to 10,000 rows. More rows become several imports, one after the other, and the step waits for each before it starts the next.',
		},
		{
			...mapper({
				method: 'getImportColumns',
				mode: 'add',
				help: '',
				dependsOn: ['mode'],
				noFieldsError: 'This table has no fields that an import can fill.',
			}),
			displayOptions: { show: { mode: ['create'] }, hide: { tableId: [''] } },
		},
		{
			...mapper({
				method: 'getImportUpsertColumns',
				mode: 'upsert',
				help: 'Match on a key field. A row with an empty key field fails, and the others are written. ',
				dependsOn: ['mode'],
				noFieldsError:
					'This table has no key field that an import can fill. Set one in Supatable, or use Row: Create or Update.',
			}),
			displayOptions: { show: { mode: ['upsert'] }, hide: { tableId: [''] } },
		},
		{
			displayName: 'Wait for the End',
			name: 'waitForEnd',
			type: 'boolean',
			default: false,
			description:
				'Whether to end the step only when the import has ended. When off, the output is the import as it was started, and nothing says yet that its rows were written.',
		},
		{
			displayName: 'Longest Wait (Seconds)',
			name: 'maxWait',
			type: 'number',
			typeOptions: { minValue: 1 },
			displayOptions: { show: { waitForEnd: [true] } },
			default: MAX_WAIT,
			description:
				'How long to wait in total for an import, including waiting for an import of somebody else on the same table branch before it starts. After that the output is the import as it is then, and the import goes on: read it with Import: Get until "poll_after_seconds" is empty. When more rows wait for the same table branch, the step waits longer, up to 30 minutes for each import, because the next import can start only then.',
		},
		optionsWith([
			branch,
			ignoreFields,
			importRequestKey,
			statusOption({
				displayName: 'Status If Created',
				name: 'status',
				description:
					'The status of a new row. Without it the table decides. A row that exists keeps its status.',
			}),
			typecast,
		]),
	],
);

function bodyOf(
	ctx: IExecuteFunctions,
	itemIndex: number,
	{ mode, matchOn }: { mode: (typeof IMPORT_MODES)[number]; matchOn: string[] },
): Omit<ImportCreate, 'rows'> {
	const isTypecast = ctx.getNodeParameter('options.typecast', itemIndex, false) === true;
	const converted = isTypecast && { typecast: true };
	if (mode !== 'upsert') return { ...converted };
	if (matchOn.length === 1) return { mode: 'upsert', match_on: matchOn, ...converted };
	throw new NodeOperationError(ctx.getNode(), 'Choose one key field to match on', {
		description:
			'An import finds its rows by one key field. If the table has none, make one in Supatable or use Row: Create or Update.',
		itemIndex,
	});
}

function readWaiting(ctx: IExecuteFunctions, itemIndex: number): Waiting {
	if (ctx.getNodeParameter('waitForEnd', itemIndex, false) !== true) {
		return { isWaiting: false, maxSeconds: 0 };
	}
	const raw = ctx.getNodeParameter('maxWait', itemIndex, MAX_WAIT);
	const isText = typeof raw === 'string' && raw.trim() !== '';
	const maxSeconds = typeof raw === 'number' || isText ? Number(raw) : NaN;
	if (Number.isFinite(maxSeconds) && maxSeconds >= 1) return { isWaiting: true, maxSeconds };
	throw new NodeOperationError(ctx.getNode(), 'Longest Wait must be a number of 1 or more', {
		description: 'Give it a number of seconds, or turn off Wait for the End.',
		itemIndex,
	});
}

function entryOf(ctx: IExecuteFunctions, itemIndex: number): ImportEntry {
	const mode = choiceOf(
		ctx.getNode(),
		'Mode',
		ctx.getNodeParameter('mode', itemIndex, 'create'),
		IMPORT_MODES,
		{ itemIndex },
	);
	const ignored = ignoredFields(ctx, itemIndex);
	const { fields, matchOn } = mapRow(ctx, itemIndex, { operation: mode, ignoreFields: ignored });
	const status = ctx.getNodeParameter('options.status', itemIndex, '') as RowStatus | '';
	const path = `${apiPath`/tables/${tableIdOf(ctx, itemIndex)}`}/imports`;
	const qs: IDataObject = branchQuery(ctx, itemIndex);
	const body = bodyOf(ctx, itemIndex, { mode, matchOn });
	const waiting = readWaiting(ctx, itemIndex);
	const ownKey = readRequestKey(ctx, itemIndex);
	return {
		itemIndex,
		row: { fields, ...(status && { status }) },
		target: { path, qs, body },
		waiting,
		...(ownKey !== undefined && { requestKey: ownKey }),
	};
}

const firstItem = ({ pairedItem }: { pairedItem?: unknown }): number =>
	([pairedItem].flat()[0] as { item: number }).item;

export const execute: OperationHandler = async function () {
	if (this.getInputData().length === 0) return [];
	const read = await eachItem(this, (itemIndex) => entryOf(this, itemIndex));
	const refused = read.flatMap((outcome) =>
		'error' in outcome ? [errorItem(outcome.error, outcome.itemIndex)] : [],
	);
	const entries = resultsOf(read);
	if (entries.length === 0) return refused;
	const groups = importGroups(entries);
	const shared = sharedImportKeys(groups);
	if (shared.size > 0 && !this.continueOnFail()) {
		const first = entries.find(
			({ requestKey: key }) => key !== undefined && shared.has(key),
		);
		throw sharedKeyError(this, first?.requestKey ?? '', first?.itemIndex ?? 0, 'import');
	}
	const validGroups: ImportEntry[][] = [];
	for (const group of groups) {
		const own = group[0]?.requestKey;
		if (own !== undefined && shared.has(own)) {
			for (const { itemIndex } of group) {
				refused.push(errorItem(sharedKeyError(this, own, itemIndex, 'import'), itemIndex));
			}
		} else {
			validGroups.push(group);
		}
	}
	if (validGroups.length === 0) return refused.sort((one, two) => firstItem(one) - firstItem(two));
	const limits = await limitsOr(this);
	if (limits instanceof Error) {
		const failed = validGroups
			.flat()
			.map(({ itemIndex }) => errorItem(limits, itemIndex));
		return [...refused, ...failed].sort((one, two) => firstItem(one) - firstItem(two));
	}
	const parts: ImportPart[] = [];
	for (const group of validGroups) {
		const groupParts = cutGroup(group, limits);
		const own = group[0]?.requestKey;
		if (own === undefined) {
			parts.push(...groupParts);
			continue;
		}
		try {
			const keys = groupParts.map((part, index) =>
				chunkKey(this, part.itemIndexes[0], own, index, 'import'),
			);
			groupParts.forEach((part, index) => parts.push({ ...part, fixedKey: keys[index] }));
		} catch (caught) {
			const error = nodeError(this.getNode(), caught, group[0].itemIndex);
			if (!this.continueOnFail()) throw error;
			for (const { itemIndex } of group) {
				refused.push(errorItem(error, itemIndex));
			}
		}
	}
	if (parts.length === 0) return refused.sort((one, two) => firstItem(one) - firstItem(two));
	const sender = new ImportSender(this, parts);
	const outputs = await sender.run();
	hintAtFailures(this, sender.imports);
	hintAtOpenImports(this, sender.imports);
	return [...refused, ...outputs].sort((one, two) => firstItem(one) - firstItem(two));
};
