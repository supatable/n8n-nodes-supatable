import type { INodeProperties } from 'n8n-workflow';
import { deepCopy } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import { eachItem, outputItems } from '../../helpers/batch';
import type { OperationHandler } from '../types';
import { GroupSender } from './groups';
import { targetOptions, targetProperties } from './inputs';
import { readTarget } from './requests';

export const description: INodeProperties[] = showFor(
	'run',
	['estimate'],
	[
		...targetProperties(true),
		{
			displayName: 'Options',
			name: 'options',
			type: 'collection',
			placeholder: 'Add option',
			default: {},
			options: targetOptions,
		},
	],
);

/** Groups the items as Run: Start does, so that each estimate is the one of a whole run. */
export const execute: OperationHandler = async function () {
	const requests = await eachItem(this, (itemIndex) => readTarget(this, itemIndex, true));
	const outcomes = await new GroupSender(this, { path: '/estimate' }).send(requests);
	return outputItems(outcomes, (estimate) => deepCopy(estimate));
};
