import type { INodeProperties } from 'n8n-workflow';
import { branch, fieldKeys, fields, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { tableIdOf } from '../../descriptions/read';
import { apiPath, apiRequest } from '../../transport';
import { includeCellStates, includeLinks, optionsWith, rowId } from './descriptions';
import { chosenFields, readEachItem, readQuery, rowIdOf } from './read';

export const description: INodeProperties[] = showFor(
	'row',
	['get'],
	[tableLocator, rowId, optionsWith([branch, fieldKeys, fields, includeCellStates, includeLinks])],
);

export const execute = readEachItem(async (ctx, itemIndex) => {
	const tableId = tableIdOf(ctx, itemIndex);
	const row = await apiRequest(ctx, {
		method: 'GET',
		path: apiPath`/tables/${tableId}/rows/${rowIdOf(ctx, itemIndex)}`,
		qs: { ...readQuery(ctx, itemIndex), fields: chosenFields(ctx, itemIndex) },
		itemIndex,
	});
	return [row];
});
