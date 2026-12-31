import type {
	IDataObject,
	IExecuteFunctions,
	IGetNodeParameterOptions,
	IHookFunctions,
	ILoadOptionsFunctions,
	INode,
	INodeExecutionData,
	INodeParameters,
	INodeTypeDescription,
	IPairedItemData,
	IPollFunctions,
	IWebhookFunctions,
	NodeExecutionHint,
	WorkflowExecuteMode,
} from 'n8n-workflow';
import { credentialsOf, type FakeConnection, requestWithAuthentication } from './http.mts';
import { completeParameters, type ParameterSource, readParameter } from './parameters.mts';
import { fakeResponse, type WebhookCall } from './webhook-call.mts';

export type LogLine = { level: string; message: string; meta?: unknown };

export type FakeOptions = FakeConnection & {
	/** Description of the node under test, for its defaults and locator rules. */
	description?: INodeTypeDescription;
	node?: Partial<INode>;
	workflow?: { id?: string; name?: string; active?: boolean };
	mode?: WorkflowExecuteMode;
	/** The object given in is changed by the node, so a second call can go on with it. */
	staticData?: IDataObject;
	executionId?: string;
};

export type ExecuteOptions = FakeOptions & {
	/** One set for all items, or one for each item. Expressions are given as their results. */
	parameters?: INodeParameters | INodeParameters[];
	/** Default: one empty item. */
	items?: INodeExecutionData[] | IDataObject[];
	continueOnFail?: boolean;
	runIndex?: number;
	/** Takes the messages that the node adds to its output. */
	hints?: string[];
};

export type SingleOptions = FakeOptions & { parameters?: INodeParameters };

type Fake<T> = { context: T; logs: LogLine[]; staticData: IDataObject };

/** A call the fake does not have fails with its name and not somewhere later. */
function strict<T extends object>(parts: object, what: string): T {
	return new Proxy(parts, {
		get(target, name, receiver) {
			if (typeof name === 'symbol' || name in target || name === 'then') {
				return Reflect.get(target, name, receiver);
			}
			throw new Error(`The fake ${what} has no "${name}". Add it to test/helpers.`);
		},
	}) as T;
}

function nodeOf({ node, description }: FakeOptions): INode {
	const version = [description?.version ?? 1].flat().at(-1) ?? 1;
	return {
		id: 'c5a0f0b2-0001-4000-8000-000000000001',
		name: description?.displayName ?? 'Supatable',
		type: `n8n-nodes-supatable.${description?.name ?? 'supatable'}`,
		typeVersion: version,
		position: [0, 0],
		parameters: {},
		...node,
	};
}

function loggerOf(logs: LogLine[]) {
	const log = (level: string) => (message: string, meta?: unknown) => {
		logs.push({ level, message, ...(meta !== undefined && { meta }) });
	};
	return { debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') };
}

function base(options: FakeOptions, logs: LogLine[], staticData: IDataObject) {
	const node = nodeOf(options);
	return {
		logger: loggerOf(logs),
		getNode: () => node,
		getCredentials: credentialsOf(node, options),
		getWorkflow: () => ({ id: 'workflow-1', name: 'Test workflow', active: true, ...options.workflow }),
		getWorkflowStaticData: () => staticData,
		getExecutionId: () => options.executionId ?? 'execution-1',
		getInstanceId: () => 'instance-1',
		getTimezone: () => 'UTC',
		getMode: () => options.mode ?? 'manual',
		getActivationMode: () => 'activate',
	};
}

function helpersOf(node: INode, options: FakeOptions, extra: object = {}) {
	const parts = {
		httpRequestWithAuthentication: requestWithAuthentication(node, options),
		returnJsonArray: (data: IDataObject | IDataObject[]) => [data].flat().map((json) => ({ json })),
		constructExecutionMetaData: (
			items: INodeExecutionData[],
			{ itemData }: { itemData: IPairedItemData | IPairedItemData[] },
		) => items.map((item) => ({ ...item, pairedItem: itemData })),
		...extra,
	};
	return strict<object>(parts, 'helpers');
}

function build<T extends object>(options: FakeOptions, what: string, more: object): Fake<T> {
	const logs: LogLine[] = [];
	const staticData = options.staticData ?? {};
	const parts = base(options, logs, staticData);
	const helpers = helpersOf(parts.getNode(), options);
	return { context: strict<T>({ ...parts, helpers, ...more }, what), logs, staticData };
}

/** `getNodeParameter(name, fallback, options)` of everything that has no items. */
function singleParameters(options: SingleOptions) {
	const source: ParameterSource = { node: nodeOf(options), description: options.description };
	const parameters = completeParameters(source, options.parameters ?? {});
	const get = (name: string, fallback?: unknown, more?: IGetNodeParameterOptions) =>
		readParameter(source, parameters, name, fallback, more);
	return { parameters, get };
}

const isItem = (item: INodeExecutionData | IDataObject): item is INodeExecutionData =>
	typeof item.json === 'object' && item.json !== null;

export function executeContext(options: ExecuteOptions = {}): Fake<IExecuteFunctions> {
	const source: ParameterSource = { node: nodeOf(options), description: options.description };
	const sets = [options.parameters ?? {}].flat().map((set) => completeParameters(source, set));
	const given = options.items ?? [{ json: {} }];
	const items = given.map((item) => (isItem(item) ? item : { json: item }));
	return build<IExecuteFunctions>(options, 'IExecuteFunctions', {
		getInputData: () => items,
		getNodeParameter: (
			name: string,
			item: number,
			fallback?: unknown,
			more?: IGetNodeParameterOptions,
		) => readParameter(source, sets[Math.min(item, sets.length - 1)] ?? {}, name, fallback, more),
		continueOnFail: () => options.continueOnFail ?? false,
		getWorkflowDataProxy: () => ({ $runIndex: options.runIndex ?? 0 }),
		getExecutionCancelSignal: () => options.abortSignal,
		isToolExecution: () => false,
		addExecutionHints: (...added: NodeExecutionHint[]) => {
			options.hints?.push(...added.map(({ message }) => message));
		},
	});
}

export function loadOptionsContext(options: SingleOptions = {}): Fake<ILoadOptionsFunctions> {
	const { parameters, get } = singleParameters(options);
	return build<ILoadOptionsFunctions>(options, 'ILoadOptionsFunctions', {
		getNodeParameter: get,
		getCurrentNodeParameters: () => parameters,
		getCurrentNodeParameter: (name: string, more?: IGetNodeParameterOptions) =>
			get(name, null, more) ?? undefined,
	});
}

export function hookContext(
	options: SingleOptions & { webhookUrl?: string } = {},
): Fake<IHookFunctions> {
	return build<IHookFunctions>({ mode: 'trigger', ...options }, 'IHookFunctions', {
		getNodeParameter: singleParameters(options).get,
		getNodeWebhookUrl: () => options.webhookUrl ?? 'https://hooks.example.com/webhook/supatable',
		getWebhookName: () => 'default',
	});
}

export function pollContext(options: SingleOptions = {}): Fake<IPollFunctions> {
	return build<IPollFunctions>({ mode: 'trigger', ...options }, 'IPollFunctions', {
		getNodeParameter: singleParameters(options).get,
		getExecutionCancelSignal: () => options.abortSignal,
		getPollBudgetMs: () => 60_000,
	});
}

/** `call` takes what `delivery` of the mock server gives. `answer` is what the node sent back. */
export function webhookContext(options: SingleOptions & { call: WebhookCall }) {
	const { headers = {}, rawBody = '', query = {} } = options.call;
	const names = Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]);
	const sent = Object.fromEntries(names) as Record<string, string>;
	const body = rawBody === '' ? {} : (JSON.parse(rawBody) as IDataObject);
	const { response, answer } = fakeResponse();
	const request = { method: 'POST', headers: sent, body, query, rawBody: Buffer.from(rawBody) };
	const fake = build<IWebhookFunctions>({ mode: 'webhook', ...options }, 'IWebhookFunctions', {
		getNodeParameter: singleParameters(options).get,
		getBodyData: () => body,
		getHeaderData: () => sent,
		getQueryData: () => query,
		getRequestObject: () => strict<object>(request, 'request'),
		getResponseObject: () => strict<object>(response, 'response'),
		getWebhookName: () => 'default',
	});
	return { ...fake, answer };
}
