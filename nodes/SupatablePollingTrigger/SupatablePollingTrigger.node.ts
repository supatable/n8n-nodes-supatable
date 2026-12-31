import type {
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IPollFunctions,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { listSearch, loadOptions } from '../Supatable/methods';
import { changedRows, sampleRows } from './poll';
import { properties } from './properties';

export class SupatablePollingTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Supatable Polling Trigger',
		name: 'supatablePollingTrigger',
		icon: {
			light: 'file:../../icons/supatable.svg',
			dark: 'file:../../icons/supatable.dark.svg',
		},
		group: ['trigger'],
		version: 1,
		subtitle: '={{ $parameter["watch"] === "updated" ? "New and Updated Rows" : "New Rows" }}',
		description:
			'Looks for new or changed rows in Supatable on a schedule. Supatable Trigger starts at once and is the better choice when Supatable can reach your n8n.',
		defaults: { name: 'Supatable Polling Trigger' },
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'supatableApi', required: true }],
		// Each instance gets its own array because n8n mutates description.properties on load.
		properties: [...properties],
	};

	methods = { listSearch, loadOptions };

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const rows = this.getMode() === 'manual' ? await sampleRows(this) : await changedRows(this);
		return rows.length > 0 ? [this.helpers.returnJsonArray(rows)] : null;
	}
}
