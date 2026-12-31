import type { INodeProperties } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import type { Run } from '../../generated/contract';
import { outputItems, resultsOf } from '../../helpers/batch';
import { apiPath, apiRequest } from '../../transport';
import type { OperationHandler } from '../types';
import { runId } from './inputs';
import { eachItemOnce } from './once';
import { outputProperties, readOutput, shownRun } from './output';
import { readText } from './requests';
import { hintAtPause, hintAtTimeout } from './started';

export const description: INodeProperties[] = showFor('run', ['get'], [runId, ...outputProperties]);

export const execute: OperationHandler = async function () {
	const outputs: Array<ReturnType<typeof readOutput>> = [];
	const outcomes = await eachItemOnce(
		this,
		(itemIndex) => {
			outputs[itemIndex] = readOutput(this, itemIndex);
			return { path: apiPath`/runs/${readText(this, itemIndex, 'runId') ?? ''}` };
		},
		async ({ path }, itemIndex) => await apiRequest(this, { method: 'GET', path, itemIndex }),
	);
	const runs = resultsOf(outcomes) as Run[];
	hintAtPause(this, runs);
	hintAtTimeout(this, runs);
	return outputItems(outcomes, (run, itemIndex) => shownRun(run, outputs[itemIndex]));
};
