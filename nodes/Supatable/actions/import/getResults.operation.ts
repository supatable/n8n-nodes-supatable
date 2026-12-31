import type { INodeProperties } from 'n8n-workflow';
import { choiceOf } from '../../descriptions/choice';
import { pagination, showFor } from '../../descriptions/common';
import { listItems } from '../../descriptions/list';
import { forEachItem } from '../types';
import { importId, importPath } from './inputs';

export const description: INodeProperties[] = showFor(
	'import',
	['getResults'],
	[
		importId,
		{
			displayName: 'Rows',
			name: 'outcome',
			type: 'options',
			options: [
				{ name: 'All Rows', value: 'all', description: 'Also created, updated and unchanged rows' },
				{
					name: 'Failed Rows',
					value: 'failed',
					description: 'Rows that were not written, with the reason',
				},
			],
			default: 'failed',
			description:
				'Which rows of the import to return. "index" is the place of the row in the import and starts at 0. The results are kept for 30 days, or until the table or branch is removed for good.',
		},
		...pagination,
	],
);

export const execute = forEachItem(async (ctx, itemIndex) => {
	const outcome = choiceOf(
		ctx.getNode(),
		'Rows',
		ctx.getNodeParameter('outcome', itemIndex, 'failed'),
		['all', 'failed'] as const,
		{ itemIndex },
	);
	return await listItems(ctx, itemIndex, {
		path: `${importPath(ctx, itemIndex)}/rows`,
		qs: { outcome },
	});
});
