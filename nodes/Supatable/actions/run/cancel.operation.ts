import type { INodeProperties } from 'n8n-workflow';
import { deepCopy } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import { outputItems } from '../../helpers/batch';
import type { OperationHandler } from '../types';
import { runId } from './inputs';
import { changeEachRun } from './once';

export const description: INodeProperties[] = showFor('run', ['cancel'], [runId]);

/** A run that has ended already is a success with `cancellation: already_final`. */
export const execute: OperationHandler = async function () {
	return outputItems(await changeEachRun(this, 'cancel'), (result) => deepCopy(result));
};
