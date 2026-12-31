import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { apiRequestAll } from '../transport';
import { limitOf } from './read';

/** The items of a list for Return All or up to Limit. */
export async function listItems(
	ctx: IExecuteFunctions,
	itemIndex: number,
	list: { path: string; qs?: IDataObject },
): Promise<IDataObject[]> {
	const items: IDataObject[] = [];
	const request = { method: 'GET' as const, ...list, itemIndex };
	for await (const page of apiRequestAll(ctx, request, limitOf(ctx, itemIndex)))
		items.push(...page);
	return items;
}
