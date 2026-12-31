import type { INodeProperties } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { tableIdOf } from '../../descriptions/read';
import { apiPath } from '../../transport';
import { confirmSwitch, deleteConfirmed } from '../confirmedDelete';

export const description: INodeProperties[] = showFor(
	'table',
	['delete'],
	[
		{ ...tableLocator, description: 'The table to delete, with all its branches and rows' },
		confirmSwitch(
			'Enrichments, webhooks and links of other tables that use the table stop working. Table: Restore brings it back with the "id" of the output, until the time in "impact.restorable_until".',
			'something new uses it in that moment, it was empty and has rows now, or a run became active when none was',
		),
	],
);

export const execute = deleteConfirmed((ctx, itemIndex) => {
	const id = tableIdOf(ctx, itemIndex);
	return { id, path: apiPath`/tables/${id}` };
});
