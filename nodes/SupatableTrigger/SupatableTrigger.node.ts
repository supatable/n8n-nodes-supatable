import type {
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import type { RowEvent, RunEvent } from '../Supatable/generated/contract';
import { listSearch, loadOptions } from '../Supatable/methods';
import { isRowEvent, isRunEvent, rowsOf, rowsWithValues, runOf } from './events';
import { checkWebhook, createWebhook, deleteWebhook, storedOf } from './lifecycle';
import { properties } from './properties';
import { refusalOf } from './signature';

export class SupatableTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Supatable Trigger',
		name: 'supatableTrigger',
		icon: {
			light: 'file:../../icons/supatable.svg',
			dark: 'file:../../icons/supatable.dark.svg',
		},
		group: ['trigger'],
		version: 1,
		subtitle: '={{ $parameter["triggerOn"] === "runEvents" ? "Run Events" : "Row Events" }}',
		description: 'Starts the workflow at once when rows or enrichment runs change in Supatable',
		defaults: { name: 'Supatable Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'supatableApi', required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		// Each instance gets its own array because n8n mutates description.properties on load.
		properties: [...properties],
	};

	methods = { listSearch, loadOptions };

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				return await checkWebhook(this);
			},
			async create(this: IHookFunctions): Promise<boolean> {
				return await createWebhook(this);
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				return await deleteWebhook(this);
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const { rawBody } = this.getRequestObject();
		const { secret } = storedOf(this);
		const refusal = refusalOf({ headers: this.getHeaderData(), rawBody, secret, now: Date.now() });
		if (refusal) {
			this.logger.warn(`A call to the Supatable Trigger was refused: ${refusal}`);
			this.getResponseObject().status(401).json({ message: 'The signature is not valid' });
			return { noWebhookResponse: true };
		}
		const event = this.getBodyData() as unknown as RowEvent | RunEvent;
		const hasValues = this.getNodeParameter('includeRowValues', false) === true;
		if (isRowEvent(event) && (!hasValues || event.type === 'row.deleted')) {
			return { workflowData: [this.helpers.returnJsonArray(rowsOf(event))] };
		}
		// A test event of Supatable, or a kind that came later. n8n answers and starts nothing.
		if (!isRowEvent(event) && !isRunEvent(event)) return {};
		// Read before answering, bounded to 8 seconds (Supatable waits 10 seconds). On failure, throwing
		// lets n8n answer 500 and keep a failed execution so Supatable retries for about 65 hours.
		const entries = isRowEvent(event)
			? await rowsWithValues(this, event)
			: [await runOf(this, event)];
		return { workflowData: [this.helpers.returnJsonArray(entries)] };
	}
}
