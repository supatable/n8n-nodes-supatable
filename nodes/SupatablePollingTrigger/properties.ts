import type { INodeProperties } from 'n8n-workflow';
import { branch, fieldKeys, fields, limit } from '../Supatable/descriptions/common';
import { tableLocator } from '../Supatable/descriptions/locators';
import { filterProperties, statusesProperty } from '../Supatable/helpers/filter';

const instantNotice: INodeProperties = {
	displayName:
		'Use <b>Supatable Trigger</b> when you can. It starts the workflow at once, does not use requests while nothing happens, and also sees deleted rows. Choose this node when Supatable cannot reach your n8n from the internet, or to use a filter or a view.',
	name: 'instantNotice',
	type: 'notice',
	default: '',
};

const watch: INodeProperties = {
	displayName: 'Watch',
	name: 'watch',
	type: 'options',
	noDataExpression: true,
	options: [
		{
			name: 'New Rows',
			value: 'created',
			description:
				'Goes by the time a row was created. A row that is approved or starts to match the filter later can be missed.',
		},
		{
			name: 'New and Updated Rows',
			value: 'updated',
			description: 'A change of the status or of a calculated value counts as an update too',
		},
	],
	default: 'created',
	description: 'What starts the workflow',
};

const loopNotice: INodeProperties = {
	displayName:
		'If this workflow changes rows of the same table, watch only new rows. Otherwise each poll finds the changes of the workflow itself, without end.',
	name: 'loopNotice',
	type: 'notice',
	default: '',
	displayOptions: { show: { watch: ['updated'] } },
};

const VIEW_HELP =
	'Use the filter of a saved view. The order of the view is not used, and Statuses below replaces its statuses.';

/** The order is always that of the changes, so nothing here may promise the sort of a view. */
const filters = filterProperties.map((property): INodeProperties => {
	if (property.name !== 'filterBy') return property;
	const options = (property.options ?? []).map((option) =>
		'value' in option && option.value === 'view' ? { ...option, description: VIEW_HELP } : option,
	);
	return { ...property, options, description: 'Which rows to watch' };
});

const statuses: INodeProperties = {
	...statusesProperty,
	default: ['active', 'staging'],
	description:
		'In a table with review, new rows start in To Review, so Active alone would miss them. Clear it to use the statuses of the view, or active rows only.',
};

export const properties: INodeProperties[] = [
	instantNotice,
	{ ...tableLocator, description: 'The table to watch' },
	watch,
	loopNotice,
	...filters,
	statuses,
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		options: [
			branch,
			fieldKeys,
			fields,
			{
				...limit,
				displayOptions: undefined,
				hint: 'The oldest changes come first and the next poll goes on with the rest. Without this option every change is returned.',
			},
		],
	},
];
