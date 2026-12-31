import type { IDataObject, IExecuteFunctions, ILoadOptionsFunctions, INode } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { isTool } from '../helpers/tool';
import type { Place } from './address';
import { idFrom } from './address';
import { TOOL_MAX_LIMIT } from './common';

const PARAMETERS: Record<Place, string> = {
	workbook: 'workbookId',
	table: 'tableId',
	view: 'viewId',
};

/** The ID of a locator that may stay empty. `name` is its path, also inside a collection. */
export const locatorId = (
	ctx: IExecuteFunctions,
	place: Place,
	itemIndex: number,
	name = PARAMETERS[place],
): string | undefined =>
	idFrom(ctx.getNode(), place, ctx.getNodeParameter(name, itemIndex, ''), itemIndex);

function chosenTable(node: INode, given: unknown, itemIndex?: number): string {
	const id = idFrom(node, 'table', given, itemIndex);
	if (id) return id;
	throw new NodeOperationError(node, 'No table is chosen', {
		description: 'Choose a table, or check the expression that gives its ID.',
		itemIndex,
	});
}

export const tableIdOf = (ctx: IExecuteFunctions, itemIndex: number): string =>
	chosenTable(ctx.getNode(), ctx.getNodeParameter('tableId', itemIndex, ''), itemIndex);

const branchIn = (value: unknown): string | undefined => String(value ?? '').trim() || undefined;

/** Undefined means the default branch of the table. An added blank branch is an error. */
export const branchIdOf = (ctx: IExecuteFunctions, itemIndex: number): string | undefined => {
	const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
	if (!('branchId' in options)) return undefined;
	const id = branchIn(options.branchId);
	if (id) return id;
	throw new NodeOperationError(ctx.getNode(), 'Branch is empty', {
		description:
			'Without it the default branch of the table would be used. Choose a branch, or remove the option.',
		itemIndex,
	});
};

/**
 * A text option in a collection, undefined when it was not added. An added option that is blank is
 * an error, because without it a guard or narrowing is lost.
 */
export function optionTextOf(
	ctx: IExecuteFunctions,
	itemIndex: number,
	{
		collection = 'options',
		name,
		label,
		hint,
	}: { collection?: string; name: string; label: string; hint: string },
): string | undefined {
	const given = ctx.getNodeParameter(collection, itemIndex, {}) as IDataObject;
	if (!(name in given)) return undefined;
	const text = String(given[name] ?? '').trim();
	if (text !== '') return text;
	throw new NodeOperationError(ctx.getNode(), `${label} is empty`, {
		description: hint,
		itemIndex,
	});
}

/** A list from a multi-select or expression. Flattens scalars, stringifies numbers, drops blanks. */
export function textListOf(value: unknown): string[] {
	const texts = [value].flat().map((item) => String(item ?? '').trim());
	return [...new Set(texts.filter((text) => text !== ''))];
}

/** Table and branch that are chosen in the editor, for the lists that depend on them. */
export const currentTable = (
	ctx: ILoadOptionsFunctions,
): { tableId: string; branchId: string | undefined } => ({
	tableId: chosenTable(ctx.getNode(), ctx.getNodeParameter('tableId', '')),
	branchId: branchIn(ctx.getNodeParameter('options.branchId', '')),
});

/** Infinity for Return All. Bounded when used as an AI agent tool. */
export function limitOf(ctx: IExecuteFunctions, itemIndex: number): number {
	const tool = isTool(ctx);
	if (!tool && ctx.getNodeParameter('returnAll', itemIndex, false)) return Infinity;
	const given: unknown = ctx.getNodeParameter('limit', itemIndex, 50);
	const isText = typeof given === 'string' && given.trim() !== '';
	const limit = typeof given === 'number' || isText ? Number(given) : NaN;
	if (!Number.isInteger(limit) || limit < 1) {
		throw new NodeOperationError(ctx.getNode(), 'Limit must be a whole number of 1 or more', {
			itemIndex,
		});
	}
	if (tool && limit > TOOL_MAX_LIMIT) {
		throw new NodeOperationError(
			ctx.getNode(),
			`Limit cannot be higher than ${TOOL_MAX_LIMIT} when used as a tool`,
			{
				description: `Choose a whole number from 1 to ${TOOL_MAX_LIMIT}.`,
				itemIndex,
			},
		);
	}
	return limit;
}

/**
 * The version in an entry of Options, undefined when the entry was not added.
 * An entry that holds no version is an error, because without it the guard is lost.
 */
export function guardVersionOf(
	ctx: IExecuteFunctions,
	itemIndex: number,
	{
		name,
		label,
		source,
		min = 0,
	}: { name: string; label: string; source: string; min?: number },
): number | undefined {
	const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
	if (!(name in options)) return undefined;
	const given = options[name];
	const isText = typeof given === 'string' && given.trim() !== '';
	const version = typeof given === 'number' || isText ? Number(given) : NaN;
	if (Number.isInteger(version) && version >= min) return version;
	const requirement = min > 0 ? `a whole number of ${min} or more` : 'a whole number';
	throw new NodeOperationError(ctx.getNode(), `${label} must be ${requirement}`, {
		description: `Use ${source}, or remove the option.`,
		itemIndex,
	});
}
