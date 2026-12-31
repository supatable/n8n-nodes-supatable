import type { INodeProperties } from 'n8n-workflow';
import { branch, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { filterProperties, statusesProperty } from '../../helpers/filter';
import { apiRequest } from '../../transport';
import { optionsWith, rowSearch, runOptions } from './descriptions';
import { branchQuery, readEachItem, rowsPath, selectionOf } from './read';

export const description: INodeProperties[] = showFor(
	'row',
	['count'],
	[
		tableLocator,
		...filterProperties,
		optionsWith([branch, ...runOptions, rowSearch, statusesProperty]),
	],
);

export const execute = readEachItem(async (ctx, itemIndex) => {
	const count = await apiRequest(ctx, {
		method: 'POST',
		path: `${rowsPath(ctx, itemIndex)}/count`,
		qs: branchQuery(ctx, itemIndex),
		body: selectionOf(ctx, itemIndex),
		itemIndex,
	});
	return [count];
});
