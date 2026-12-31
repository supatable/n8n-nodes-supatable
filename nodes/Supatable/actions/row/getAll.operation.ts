import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { branch, fieldKeys, fields, pagination, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { limitOf } from '../../descriptions/read';
import type { RowQuery, Sort } from '../../generated/contract';
import { filterProperties, readSort, sortProperty, statusesProperty } from '../../helpers/filter';
import {
	includeCellStates,
	includeLinks,
	optionsWith,
	rowSearch,
	runOptions,
} from './descriptions';
import { chosenFields, findRows, readEachItem, readQuery, selectionOf } from './read';

export const description: INodeProperties[] = showFor(
	'row',
	['getAll'],
	[
		tableLocator,
		...pagination,
		...filterProperties,
		optionsWith([
			branch,
			fieldKeys,
			fields,
			includeCellStates,
			includeLinks,
			...runOptions,
			rowSearch,
			sortProperty,
			statusesProperty,
		]),
	],
);

function queryOf(ctx: IExecuteFunctions, itemIndex: number): RowQuery {
	const given = ctx.getNodeParameter('options.sort', itemIndex, {}) as { rule?: Partial<Sort>[] };
	const sort = readSort(ctx.getNode(), given, itemIndex);
	const names = chosenFields(ctx, itemIndex);
	return {
		...selectionOf(ctx, itemIndex),
		...(sort && sort.length > 0 && { sort }),
		...(names.length > 0 && { fields: names }),
	};
}

export const execute = readEachItem(
	async (ctx, itemIndex) =>
		await findRows(ctx, itemIndex, {
			query: queryOf(ctx, itemIndex),
			qs: readQuery(ctx, itemIndex),
			limit: limitOf(ctx, itemIndex),
		}),
);
