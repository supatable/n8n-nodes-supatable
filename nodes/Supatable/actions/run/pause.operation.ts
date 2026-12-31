import type { INodeProperties } from 'n8n-workflow';
import { deepCopy } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import { outputItems } from '../../helpers/batch';
import type { OperationHandler } from '../types';
import { runId } from './inputs';
import { changeEachRun } from './once';

export const description: INodeProperties[] = showFor('run', ['pause'], [runId]);

/** The API only takes the request. The run stops after the work that is under way. */
export const execute: OperationHandler = async function () {
	return outputItems(await changeEachRun(this, 'pause'), (result) => deepCopy(result));
};
