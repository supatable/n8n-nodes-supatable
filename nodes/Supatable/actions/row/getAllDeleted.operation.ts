import type { INodeProperties } from 'n8n-workflow';
import { branch, fieldKeys, fields, pagination, showFor } from '../../descriptions/common';
import { listItems } from '../../descriptions/list';
import { tableLocator } from '../../descriptions/locators';
import { optionsWith } from './descriptions';
import { answerQuery, chosenFields, readEachItem, rowsPath } from './read';

export const description: INodeProperties[] = showFor(
	'row',
	['getAllDeleted'],
	[tableLocator, ...pagination, optionsWith([branch, fieldKeys, fields])],
);

export const execute = readEachItem(
	async (ctx, itemIndex) =>
		await listItems(ctx, itemIndex, {
			path: `${rowsPath(ctx, itemIndex)}/deleted`,
			qs: { ...answerQuery(ctx, itemIndex), fields: chosenFields(ctx, itemIndex) },
		}),
);
