import type { INode, INodeProperties, INodeTypeDescription } from 'n8n-workflow';
import { NodeHelpers } from 'n8n-workflow';
import { Supatable } from '../../../nodes/Supatable/Supatable.node';
import { SupatablePollingTrigger } from '../../../nodes/SupatablePollingTrigger/SupatablePollingTrigger.node';
import { SupatableTrigger } from '../../../nodes/SupatableTrigger/SupatableTrigger.node';
import { readPackageFile } from '../../helpers/source.mts';

/** null for any value, a list for the values that are allowed, an object for what is inside. */
export type Shape = null | unknown[] | { [name: string]: Shape };

type BuiltinNode = {
	versions: number[];
	credentials: string[];
	parameters: { [name: string]: Shape };
};

/**
 * What the examples use of the nodes that come with n8n, read from the released packages in
 * `sources`. The package of those nodes is too large to install it only for this test.
 */
export const BUILTIN = JSON.parse(readPackageFile('test/unit/examples/builtin-nodes.json')) as {
	sources: string[];
	nodes: Record<string, BuiltinNode>;
};

export const OURS: Record<string, INodeTypeDescription> = Object.fromEntries(
	[new Supatable(), new SupatableTrigger(), new SupatablePollingTrigger()].map(
		({ description }) => [`n8n-nodes-supatable.${description.name}`, description],
	),
);

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** Everything in `given` that a shape does not have. */
export function shapeProblems(given: unknown, shape: Shape, path = ''): string[] {
	if (shape === null) return [];
	if (Array.isArray(shape)) {
		const isAllowed = [given].flat().every((value) => shape.includes(value));
		return isAllowed ? [] : [`${path}: ${JSON.stringify(given)} is not a choice`];
	}
	if (Array.isArray(given)) {
		return given.flatMap((item, index) => shapeProblems(item, shape, `${path}[${index}]`));
	}
	if (!isObject(given)) return [`${path}: has no parameters inside`];
	return Object.entries(given).flatMap(([name, value]) => {
		const place = path ? `${path}.${name}` : name;
		return name in shape ? shapeProblems(value, shape[name], place) : [`${place}: unknown`];
	});
}

/** Everything in `given` that n8n dropped or changed. */
function lost(given: unknown, kept: unknown, path: string): string[] {
	if (Array.isArray(given) || isObject(given)) {
		const inner = (kept ?? {}) as Record<string, unknown>;
		return Object.entries(given).flatMap(([name, value]) => {
			const place = path ? `${path}.${name}` : name;
			return name in inner ? lost(value, inner[name], place) : [`${place}: unknown or not shown`];
		});
	}
	return given === kept ? [] : [`${path}: ${String(given)} became ${String(kept)}`];
}

/** n8n itself adds this parameter to every node that polls. */
const pollTimes: INodeProperties = {
	displayName: 'Poll Times',
	name: 'pollTimes',
	type: 'fixedCollection',
	typeOptions: { multipleValues: true },
	default: {},
	options: [
		{
			name: 'item',
			displayName: 'Item',
			values: ['mode', 'value', 'unit'].map((name) => ({
				displayName: name,
				name,
				type: 'json',
				default: '',
			})),
		},
	],
};

type Option = NonNullable<INodeProperties['options']>[number];

const isInner = (option: Option): option is INodeProperties => 'type' in option;

/** Shape of one of our parameters. n8n itself does not check the value of a choice. */
function shapeOf({ type, typeOptions, options = [] }: INodeProperties): Shape {
	if (typeOptions?.loadOptionsMethod) return null;
	if (type === 'options' || type === 'multiOptions') {
		return options.flatMap((option) => ('value' in option ? [option.value] : []));
	}
	if (type === 'collection') return shapesOf(options.filter(isInner));
	if (type !== 'fixedCollection') return null;
	const groups = options.flatMap((option) => ('values' in option ? [option] : []));
	return Object.fromEntries(groups.map(({ name, values }) => [name, shapesOf(values)]));
}

const shapesOf = (properties: INodeProperties[]): { [name: string]: Shape } =>
	Object.fromEntries(properties.map((property) => [property.name, shapeOf(property)]));

/** Reads the parameters as n8n does when a workflow is opened, and lists what is wrong with them. */
export function parameterProblems(node: INode, description: INodeTypeDescription): string[] {
	const { polling, properties: own } = description;
	const properties = polling ? [pollTimes, ...own] : own;
	const { parameters } = node;
	const full = NodeHelpers.getNodeParameters(
		properties,
		parameters,
		true,
		false,
		node,
		description,
	);
	const complete = { ...node, parameters: full ?? {} };
	const { parameters: issues = {} } =
		NodeHelpers.getNodeParametersIssues(properties, complete, description) ?? {};
	const shown = properties.filter((property) =>
		NodeHelpers.displayParameter(complete.parameters, property, node, description),
	);
	const problems = [...lost(parameters, full, ''), ...Object.values(issues).flat()];
	return problems.length > 0 ? problems : shapeProblems(parameters, shapesOf(shown));
}
