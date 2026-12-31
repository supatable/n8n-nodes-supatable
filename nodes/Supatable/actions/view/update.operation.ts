import type { INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { branch, showFor } from '../../descriptions/common';
import { tableLocator, viewLocator } from '../../descriptions/locators';
import { guardVersionOf } from '../../descriptions/read';
import type { ViewUpdate } from '../../generated/contract';
import { apiPath, apiRequest } from '../../transport';
import { optionsWith } from '../row/descriptions';
import { branchQuery } from '../row/read';
import { forEachItem } from '../types';
import {
	ifRevision,
	readViewFilter,
	readViewSettings,
	REVISION,
	viewFilterProperties,
	viewIdOf,
	viewSettings,
	viewsPath,
} from './settings';

const newName: INodeProperties = {
	displayName: 'Name',
	name: 'name',
	type: 'string',
	default: '',
	description: 'The new name, up to 100 characters',
};

const changedSettings = [newName, ...viewSettings(true)].sort((one, two) =>
	one.displayName.localeCompare(two.displayName),
);

export const description: INodeProperties[] = showFor(
	'view',
	['update'],
	[
		tableLocator,
		{
			...viewLocator,
			required: true,
			description: 'The view to change. Of a board or a chart only the name can change.',
		},
		...viewFilterProperties(true),
		{
			displayName: 'Update Fields',
			name: 'updateFields',
			type: 'collection',
			placeholder: 'Add Field',
			default: {},
			options: changedSettings,
		},
		optionsWith([branch, ifRevision('Change the view')]),
	],
);

export const execute = forEachItem(async (ctx, itemIndex) => {
	const filter = readViewFilter(ctx, itemIndex, true);
	const changes: ViewUpdate = {
		...readViewSettings(ctx, itemIndex, 'updateFields'),
		...(filter !== undefined && { filter }),
	};
	if (Object.keys(changes).length === 0) {
		throw new NodeOperationError(ctx.getNode(), 'There is nothing to change', {
			description: 'Choose a filter, or add at least one entry under Update Fields.',
			itemIndex,
		});
	}
	const revision = guardVersionOf(ctx, itemIndex, REVISION);
	const body: ViewUpdate = {
		...changes,
		...(revision !== undefined && { if_revision: revision }),
	};
	const path = `${viewsPath(ctx, itemIndex)}${apiPath`/${viewIdOf(ctx, itemIndex)}`}`;
	const qs = branchQuery(ctx, itemIndex);
	return [await apiRequest(ctx, { method: 'PATCH', path, qs, body, itemIndex })];
});
