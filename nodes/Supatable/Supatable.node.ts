import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { handlerOf, properties } from './actions';
import { toolError, toolOutput } from './helpers/tool';
import { listSearch, loadOptions, resourceMapping } from './methods';

export class Supatable implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Supatable',
		name: 'supatable',
		icon: {
			light: 'file:../../icons/supatable.svg',
			dark: 'file:../../icons/supatable.dark.svg',
		},
		group: ['transform'],
		version: 1,
		subtitle: '={{ $parameter["operation"] + ": " + $parameter["resource"] }}',
		description: 'Read and change tables in Supatable and run enrichments',
		defaults: { name: 'Supatable' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'supatableApi', required: true }],
		// Each instance gets its own array because n8n mutates description.properties on load.
		properties: [...properties],
	};

	methods = { listSearch, loadOptions, resourceMapping };

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		try {
			const resource = this.getNodeParameter('resource', 0);
			const operation = this.getNodeParameter('operation', 0);
			const handler = handlerOf(this.getNode(), resource, operation);
			return [toolOutput(this, await handler.call(this, this.getInputData()))];
		} catch (error) {
			throw toolError(this, error);
		}
	}
}
