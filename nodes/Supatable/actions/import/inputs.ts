import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import type { Outcome } from '../../helpers/batch';
import type { ApiRequest } from '../../transport';
import { apiPath, apiRequest } from '../../transport';
import { eachItemOnce } from '../run/once';
import { readText } from '../run/requests';

export const importId: INodeProperties = {
	displayName: 'Import ID',
	name: 'importId',
	type: 'string',
	default: '',
	required: true,
	placeholder: 'e.g. imp_m5x2h1k40061',
	description: 'The ID that Import: Start gives',
};

export const importPath = (ctx: IExecuteFunctions, itemIndex: number): string =>
	apiPath`/imports/${readText(ctx, itemIndex, 'importId') ?? ''}`;

/** One request for each import, also when several items have the same one. */
export const callEachImport = async (
	ctx: IExecuteFunctions,
	method: ApiRequest['method'],
	action = '',
): Promise<Outcome<IDataObject>[]> =>
	await eachItemOnce(
		ctx,
		(itemIndex) => ({ path: `${importPath(ctx, itemIndex)}${action}` }),
		async ({ path }, itemIndex) => await apiRequest(ctx, { method, path, itemIndex }),
	);
