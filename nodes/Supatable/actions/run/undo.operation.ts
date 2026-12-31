import type { INodeProperties } from 'n8n-workflow';
import { deepCopy } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import { outputItems, resultsOf } from '../../helpers/batch';
import type { OperationHandler } from '../types';
import { runId } from './inputs';
import { changeEachRun } from './once';

export const description: INodeProperties[] = showFor('run', ['undo'], [runId]);

/** A large run or busy rows can need several calls, and `complete` of the output says if this was the last. */
export const execute: OperationHandler = async function () {
	const outcomes = await changeEachRun(this, 'undo');
	if (resultsOf(outcomes).some(({ complete }) => complete === false)) {
		this.addExecutionHints({
			message:
				'Not everything is undone yet, because the run is large or something else is changing its rows. Execute this step again after a moment, until "complete" in the output is true.',
			location: 'outputPane',
			type: 'warning',
		});
	}
	return outputItems(outcomes, (result) => deepCopy(result));
};
