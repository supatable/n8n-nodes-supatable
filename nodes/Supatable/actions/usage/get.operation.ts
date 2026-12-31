import type { IDataObject } from 'n8n-workflow';
import { deepCopy } from 'n8n-workflow';
import { apiRequest } from '../../transport';
import type { OperationHandler } from '../types';
import { forEachItem } from '../types';

/** The balance is the same for all items, so it is read once and every item gets a copy. */
export const execute: OperationHandler = async function (items) {
	let usage: Promise<IDataObject> | undefined;
	return await forEachItem(async (ctx) => {
		usage ??= apiRequest(ctx, { method: 'GET', path: '/usage' });
		return [deepCopy(await usage)];
	}).call(this, items);
};
