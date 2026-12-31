import {
	type IDataObject,
	type IGetNodeParameterOptions,
	type INode,
	type INodeParameters,
	type INodeProperties,
	type INodeTypeDescription,
	NodeHelpers,
	NodeOperationError,
} from 'n8n-workflow';

type Locator = { __rl: true; mode: string; value: unknown };

const isObject = (value: unknown): value is IDataObject =>
	typeof value === 'object' && value !== null;

const isLocator = (value: unknown): value is Locator => isObject(value) && value.__rl === true;

function valueAt(parameters: INodeParameters, path: string): unknown {
	const names = path.split(/[.[\]]+/).filter((name) => name !== '');
	return names.reduce<unknown>((at, name) => (isObject(at) ? at[name] : undefined), parameters);
}

export type ParameterSource = {
	node: INode;
	/** With it the defaults and the address rules of the locators apply, as in n8n. */
	description?: INodeTypeDescription;
};

/** The parameters as n8n gives them to a node: with defaults, without those that are not shown. */
export function completeParameters(
	{ node, description }: ParameterSource,
	parameters: INodeParameters,
): INodeParameters {
	if (!description) return parameters;
	const { properties } = description;
	return (
		NodeHelpers.getNodeParameters(properties, parameters, true, false, node, description) ?? {}
	);
}

function propertyOf(source: ParameterSource, parameters: INodeParameters, name: string) {
	const { node, description } = source;
	return description?.properties.find(
		(item) =>
			item.name === name && NodeHelpers.displayParameter(parameters, item, node, description),
	);
}

function extracted(source: ParameterSource, property: INodeProperties | undefined, value: Locator) {
	const rule = property?.modes?.find((mode) => mode.name === value.mode)?.extractValue;
	if (!rule || rule.type !== 'regex' || typeof value.value !== 'string') return value.value;
	const { regex } = rule;
	const match = new RegExp(regex instanceof RegExp ? regex.source : String(regex)).exec(
		value.value,
	);
	if (match?.length === 2) return match[1];
	const text = `ERROR: ${property?.displayName ?? 'The'} parameter's value is invalid.`;
	throw new NodeOperationError(source.node, text);
}

/** `getNodeParameter` of one item: the value, else the fallback, else an error. */
export function readParameter(
	source: ParameterSource,
	parameters: INodeParameters,
	name: string,
	fallback?: unknown,
	options: IGetNodeParameterOptions = {},
): unknown {
	if (options.ensureType) throw new Error('The fake does not convert types (`ensureType`).');
	const value = valueAt(parameters, name);
	if (value === undefined) {
		if (fallback !== undefined) return fallback;
		throw new Error(`Could not get parameter "${name}"`);
	}
	if (!options.extractValue || !isLocator(value)) return value;
	return extracted(source, propertyOf(source, parameters, name), value);
}
