import type { INodeProperties } from 'n8n-workflow';
import { deepCopy } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import { optionTextOf } from '../../descriptions/read';
import type { Run } from '../../generated/contract';
import { eachItem, outputItems } from '../../helpers/batch';
import type { OperationHandler } from '../types';
import { GroupSender } from './groups';
import { maxEstimate, requestKey, targetOptions, targetProperties } from './inputs';
import { readRequestKey } from '../../helpers/requestKeys';
import type { RunRequest } from './requests';
import { readMaxEstimate, readTarget } from './requests';
import { hintAtEnd, withStarted } from './started';

const [branch, ...selectionOptions] = targetOptions;

export const description: INodeProperties[] = showFor(
	'run',
	['start'],
	[
		...targetProperties(false),
		maxEstimate,
		{
			displayName: 'Options',
			name: 'options',
			type: 'collection',
			placeholder: 'Add option',
			default: {},
			options: [
				branch,
				{
					displayName: 'Mapping Revision',
					name: 'mappingRevision',
					type: 'string',
					default: '',
					placeholder: 'e.g. mr_7d1c0a',
					description:
						'The mapping_revision of Run: Estimate. Nothing starts when the enrichment changed since then.',
				},
				requestKey,
				...selectionOptions,
			],
		},
	],
);

/** One run for all items with the same settings. More rows than a run can take become several runs. */
export const execute: OperationHandler = async function () {
	const requests = await eachItem(this, (itemIndex): RunRequest => {
		const { body, ...target } = readTarget(this, itemIndex);
		const revision = optionTextOf(this, itemIndex, {
			name: 'mappingRevision',
			label: 'Mapping Revision',
			hint: 'Without it the run would start even when the enrichment changed. Give it a value, or remove the option.',
		});
		return {
			...target,
			body: {
				...body,
				...(revision && { mapping_revision: revision }),
				...readMaxEstimate(this, itemIndex),
			},
			requestKey: readRequestKey(this, itemIndex),
		};
	});
	const sender = new GroupSender(this, { operation: 'run.start' });
	try {
		const outcomes = await sender.send(requests);
		hintAtEnd(this, sender.answers as Run[]);
		return outputItems(outcomes, (run) => deepCopy(run));
	} catch (error) {
		throw withStarted(error, sender.answers);
	}
};
