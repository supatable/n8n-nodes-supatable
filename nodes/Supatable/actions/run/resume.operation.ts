import type { INodeProperties } from 'n8n-workflow';
import { deepCopy } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import type { RunResumeResult } from '../../generated/contract';
import { outputItems, resultsOf } from '../../helpers/batch';
import type { OperationHandler } from '../types';
import { runId } from './inputs';
import { changeEachRun } from './once';
import { hintAtEnd } from './started';

export const description: INodeProperties[] = showFor('run', ['resume'], [runId]);

/** The run goes on after this step, as after Run: Start. */
export const execute: OperationHandler = async function () {
	const outcomes = await changeEachRun(this, 'resume');
	const runs = resultsOf(outcomes).map((result) => (result as unknown as RunResumeResult).run);
	hintAtEnd(this, [...new Map(runs.map((run) => [run.id, run])).values()]);
	return outputItems(outcomes, (result) => deepCopy(result));
};
