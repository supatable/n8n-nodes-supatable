import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { choiceOf } from '../../descriptions/choice';
import { branch, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { guardVersionOf } from '../../descriptions/read';
import type { LinksChangeResult } from '../../generated/contract';
import { apiRequest } from '../../transport';
import { idsIn } from '../run/requests';
import { forEachItem } from '../types';
import { ifVersion, linkField, optionsWith, rowId, VERSION } from './descriptions';
import { linksPath } from './links';
import { branchQuery } from './read';

const ID_LIST =
	'One ID, several with commas between them, or an expression that gives a list. Up to 100.';

const idList = (
	mode: string,
	shown: Pick<INodeProperties, 'displayName' | 'name' | 'description'>,
): INodeProperties => ({
	type: 'string',
	default: '',
	placeholder: 'e.g. itm_m5x1q8b80042',
	displayOptions: { show: { changeBy: [mode] } },
	...shown,
});

export const description: INodeProperties[] = showFor(
	'row',
	['changeLinks'],
	[
		tableLocator,
		rowId,
		linkField,
		{
			displayName: 'Change',
			name: 'changeBy',
			type: 'options',
			options: [
				{
					name: 'Add or Remove Links',
					value: 'addRemove',
					description: 'Change these links and keep all others',
				},
				{
					name: 'Remove All Links',
					value: 'removeAll',
					description:
						'Leave the row without links in this field. One step changes at most 200 links, so a row with more gives an error and no link changes. For more, read the IDs with Row: Get Links and remove up to 100 at a time with Add or Remove Links.',
				},
				{
					name: 'Set All Links',
					value: 'set',
					description: 'Link exactly these rows and remove all other links',
				},
			],
			default: 'addRemove',
			description:
				'How to change the links. The rows themselves stay in both tables. Without the scope rows:read, added, removed and total in the output are empty.',
		},
		idList('addRemove', {
			displayName: 'Row IDs to Link',
			name: 'add',
			description: `Rows of the linked table. A row that is linked already is no error. ${ID_LIST}`,
		}),
		idList('addRemove', {
			displayName: 'Row IDs to Unlink',
			name: 'remove',
			description: `Rows whose link to remove. A row that is not linked is no error. ${ID_LIST}`,
		}),
		{
			...idList('set', {
				displayName: 'Row IDs',
				name: 'set',
				description: `All rows that the field links after this step. ${ID_LIST} An empty list or text is an error and no link changes. To unlink every row, choose Remove All Links.`,
			}),
			required: true,
		},
		optionsWith([branch, ifVersion('Change the links of the row', 'no link is changed')]),
	],
);

type Change = { add?: string[]; remove?: string[] } | { set: string[] };

/** An empty list or text is most often a wrong expression, and must not remove every link. */
function rowsToSet(ctx: IExecuteFunctions, itemIndex: number): string[] {
	const ids = idsIn(ctx.getNodeParameter('set', itemIndex, ''));
	if (ids.length > 0) return ids;
	throw new NodeOperationError(ctx.getNode(), 'No row to link is given', {
		description:
			'No link was changed. Give the IDs of the rows. To unlink every row, choose Remove All Links.',
		itemIndex,
	});
}

function changeOf(ctx: IExecuteFunctions, itemIndex: number): Change {
	const changeBy = choiceOf(
		ctx.getNode(),
		'Change',
		ctx.getNodeParameter('changeBy', itemIndex, 'addRemove'),
		['addRemove', 'removeAll', 'set'] as const,
		{ itemIndex },
	);
	if (changeBy === 'removeAll') return { set: [] };
	if (changeBy === 'set') return { set: rowsToSet(ctx, itemIndex) };
	const [add, remove] = ['add', 'remove'].map((name) =>
		idsIn(ctx.getNodeParameter(name, itemIndex, '')),
	);
	if (add.length + remove.length === 0) {
		throw new NodeOperationError(ctx.getNode(), 'There is nothing to change', {
			description: 'Give the ID of at least one row to link or to unlink.',
			itemIndex,
		});
	}
	return { ...(add.length > 0 && { add }), ...(remove.length > 0 && { remove }) };
}

export const execute = forEachItem(async (ctx, itemIndex) => {
	const version = guardVersionOf(ctx, itemIndex, VERSION);
	const body = {
		...changeOf(ctx, itemIndex),
		...(version !== undefined && { if_version: version }),
	};
	const path = linksPath(ctx, itemIndex);
	const qs = branchQuery(ctx, itemIndex);
	const result = await apiRequest<LinksChangeResult>(ctx, {
		method: 'POST',
		path,
		qs,
		body,
		itemIndex,
	});
	return [result as unknown as IDataObject];
});
