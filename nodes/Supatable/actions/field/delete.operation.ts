import type { INodeProperties } from 'n8n-workflow';
import { branch, showFor } from '../../descriptions/common';
import { tableLocator } from '../../descriptions/locators';
import { branchIdOf, tableIdOf } from '../../descriptions/read';
import { apiPath } from '../../transport';
import { confirmSwitch, deleteConfirmed } from '../confirmedDelete';

export const description: INodeProperties[] = showFor(
	'field',
	['delete'],
	[
		tableLocator,
		{
			displayName: 'Field Name or ID',
			name: 'fieldId',
			type: 'options',
			typeOptions: {
				loadOptionsMethod: 'getFields',
				loadOptionsDependsOn: ['tableId.value', 'options.branchId'],
			},
			default: '',
			required: true,
			description:
				'The field (column) to delete. A field that an enrichment, a view, a rollup of a linked table, an open review or a webhook uses cannot be deleted before it is removed there, and a key field or a field that links rows never. Field names are not accepted; specify a field ID (use Table: Get to find IDs). Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		},
		confirmSwitch(
			'The field goes with its values in every row. It can come back only when no row had a value in it, and only in the console: "impact.restorable" of the output is "console" then, and empty when nobody can bring it back.',
			'something new uses it in that moment, or it was empty and has values now',
		),
		{
			displayName: 'Options',
			name: 'options',
			type: 'collection',
			placeholder: 'Add option',
			default: {},
			options: [branch],
		},
	],
);

export const execute = deleteConfirmed((ctx, itemIndex) => {
	const id = String(ctx.getNodeParameter('fieldId', itemIndex, '') ?? '').trim();
	return {
		id,
		path: apiPath`/tables/${tableIdOf(ctx, itemIndex)}/fields/${id}`,
		qs: { branch_id: branchIdOf(ctx, itemIndex) },
	};
});
