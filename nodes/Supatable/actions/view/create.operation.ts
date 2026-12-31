import type { INodeProperties } from 'n8n-workflow';
import { branch, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import type { ViewCreate } from '../../generated/contract';
import { apiRequest, idempotencyKey } from '../../transport';
import { optionsWith } from '../row/descriptions';
import { branchQuery } from '../row/read';
import { forEachItem } from '../types';
import {
	readViewFilter,
	readViewSettings,
	viewFilterProperties,
	viewSettings,
	viewsPath,
} from './settings';

export const description: INodeProperties[] = showFor(
	'view',
	['create'],
	[
		tableLocator,
		{
			displayName: 'Name',
			name: 'name',
			type: 'string',
			default: '',
			required: true,
			placeholder: 'e.g. Leads without size',
			description:
				'The name of the view, up to 100 characters. Everybody in the team sees the view.',
		},
		...viewFilterProperties(false),
		{
			displayName: 'Additional Fields',
			name: 'additionalFields',
			type: 'collection',
			placeholder: 'Add Field',
			default: {},
			options: viewSettings(false),
		},
		optionsWith([branch]),
	],
);

/** Leaves out what was added and stayed empty, because a new view has none of it anyway. */
const filled = (settings: object) =>
	Object.fromEntries(
		Object.entries(settings).filter(
			([, value]) => value !== null && !(Array.isArray(value) && value.length === 0),
		),
	);

export const execute = forEachItem(async (ctx, itemIndex) => {
	const path = viewsPath(ctx, itemIndex);
	const qs = branchQuery(ctx, itemIndex);
	const filter = readViewFilter(ctx, itemIndex, false);
	const body: ViewCreate = {
		name: ctx.getNodeParameter('name', itemIndex) as string,
		...(filter && { filter }),
		...filled(readViewSettings(ctx, itemIndex, 'additionalFields')),
	};
	const view = await apiRequest(ctx, {
		method: 'POST',
		path,
		qs,
		body,
		idempotencyKey: idempotencyKey(ctx, 'view.create', itemIndex, { path, qs, body }),
		itemIndex,
	});
	return [view];
});
