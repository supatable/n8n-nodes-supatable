import type { INodeProperties } from 'n8n-workflow';
import { branch, pagination, showFor } from '../../descriptions/common';
import { listItems } from '../../descriptions/list';
import { tableLocator } from '../../descriptions/locators';
import { linkField, optionsWith, rowId } from './descriptions';
import { linksPath } from './links';
import { branchQuery, readEachItem } from './read';

export const description: INodeProperties[] = showFor(
	'row',
	['getLinks'],
	[tableLocator, rowId, linkField, ...pagination, optionsWith([branch])],
);

export const execute = readEachItem(
	async (ctx, itemIndex) =>
		await listItems(ctx, itemIndex, {
			path: linksPath(ctx, itemIndex),
			qs: branchQuery(ctx, itemIndex),
		}),
);
