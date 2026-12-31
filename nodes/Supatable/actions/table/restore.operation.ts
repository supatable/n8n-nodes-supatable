import type { INodeProperties } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import { deletedTableLocator } from '../../descriptions/locators';
import { tableIdOf } from '../../descriptions/read';
import { apiPath, apiRequest } from '../../transport';
import { forEachItem } from '../types';

export const description: INodeProperties[] = showFor('table', ['restore'], [deletedTableLocator]);

/** A table that is not deleted is the answer as it is, so a repeat changes nothing. */
export const execute = forEachItem(async (ctx, itemIndex) => {
	const path = apiPath`/tables/${tableIdOf(ctx, itemIndex)}/restore`;
	return [await apiRequest(ctx, { method: 'POST', path, itemIndex })];
});
