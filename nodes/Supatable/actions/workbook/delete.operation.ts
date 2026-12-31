import type { INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import { workbookLocator } from '../../descriptions/locators';
import { locatorId } from '../../descriptions/read';
import { apiPath } from '../../transport';
import { confirmSwitch, deleteConfirmed } from '../confirmedDelete';

export const description: INodeProperties[] = showFor(
	'workbook',
	['delete'],
	[
		{
			...workbookLocator,
			required: true,
			description:
				'The workbook to delete. Its tables go with it, except those that are in another workbook as well.',
		},
		confirmSwitch(
			'The workbook itself and its reports, which "impact.reports" of the output names, cannot be brought back. Table: Restore brings back its tables, with the IDs in "impact.tables_deleted" of the output, until the time in "impact.restorable_until". "impact.rows" and "impact.active_runs" are empty unless Count Rows and Active Runs First is on.',
			'its tables or reports changed in that moment',
		),
		{
			displayName: 'Options',
			name: 'options',
			type: 'collection',
			placeholder: 'Add option',
			default: {},
			options: [
				{
					displayName: 'Count Rows and Active Runs First',
					name: 'countContent',
					type: 'boolean',
					default: false,
					description:
						'Whether to count what the tables that go with the workbook have, for "impact.rows" and "impact.active_runs" of the output. It does not stop the delete. In a very large workbook counting can take too long. The step then fails and nothing is deleted.',
				},
			],
		},
	],
);

export const execute = deleteConfirmed((ctx, itemIndex) => {
	const id = locatorId(ctx, 'workbook', itemIndex);
	const isCounted = ctx.getNodeParameter('options.countContent', itemIndex, false) === true;
	const counted = isCounted ? { counted: ['rows', 'active_runs'] } : {};
	if (id) return { id, path: apiPath`/workbooks/${id}`, ...counted };
	throw new NodeOperationError(ctx.getNode(), 'No workbook is chosen', {
		description: 'Choose a workbook, or check the expression that gives its ID.',
		itemIndex,
	});
});
