import type { IDataObject, IPollFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { idFrom } from '../Supatable/descriptions/address';
import { choiceOf } from '../Supatable/descriptions/choice';
import { textListOf } from '../Supatable/descriptions/read';
import type { RowQuery, RowStatus } from '../Supatable/generated/contract';
import { readSelection } from '../Supatable/helpers/filter';
import { rowQuery } from '../Supatable/helpers/mapping';
import { apiPath } from '../Supatable/transport';
import type { Watch } from './state';

export type Settings = {
	path: string;
	qs: IDataObject;
	/** What the rows have to match, and the fields to return. */
	query: RowQuery;
	watch: Watch;
	/** Infinity without the option. */
	limit: number;
	/** Table, branch and kind of change. What was seen counts only for the same source. */
	source: string;
};

function refuse(ctx: IPollFunctions, message: string, description: string): never {
	throw new NodeOperationError(ctx.getNode(), message, { description });
}

function limitOf(ctx: IPollFunctions): number {
	const given = ctx.getNodeParameter('options.limit', Infinity) as unknown;
	const isText = typeof given === 'string' && given.trim() !== '';
	const limit = typeof given === 'number' || isText ? Number(given) : NaN;
	if (limit === Infinity || (Number.isInteger(limit) && limit >= 1)) return limit;
	const hint = 'Enter a number, or remove the option to get every change.';
	return refuse(ctx, 'Limit must be a whole number of 1 or more', hint);
}

export function readSettings(ctx: IPollFunctions): Settings {
	const node = ctx.getNode();
	const tableId = idFrom(node, 'table', ctx.getNodeParameter('tableId', ''));
	if (!tableId) {
		const hint = 'Choose a table, or check the expression that gives its ID.';
		return refuse(ctx, 'No table is chosen', hint);
	}
	const options = ctx.getNodeParameter('options', {}) as IDataObject;
	const branchId = String(options.branchId ?? '').trim();
	if ('branchId' in options && branchId === '') {
		refuse(
			ctx,
			'Branch is empty',
			'Without it the default branch of the table would be used. Choose a branch, or remove the option.',
		);
	}
	const fieldKey = choiceOf(
		node,
		'Field Keys',
		ctx.getNodeParameter('options.fieldKey', 'name'),
		['id', 'name'] as const,
	);
	const watch: Watch = choiceOf(
		node,
		'Watch',
		ctx.getNodeParameter('watch', 'created'),
		['created', 'updated'] as const,
	);
	const statuses = textListOf(ctx.getNodeParameter('statuses', [])) as RowStatus[];
	const fields = textListOf(ctx.getNodeParameter('options.fields', []));
	const read = (name: string, fallback: unknown) => ctx.getNodeParameter(name, fallback);
	return {
		path: `${apiPath`/tables/${tableId}/rows`}/query`,
		qs: rowQuery({ branchId, fieldKey }),
		query: {
			...readSelection(node, read, statuses.length > 0 ? { statuses } : {}),
			...(fields.length > 0 && { fields }),
		},
		watch,
		limit: limitOf(ctx),
		source: [tableId, branchId, watch].join(' '),
	};
}
