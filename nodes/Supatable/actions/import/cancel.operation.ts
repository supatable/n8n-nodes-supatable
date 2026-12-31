import type { INodeProperties } from 'n8n-workflow';
import { deepCopy } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import { outputItems } from '../../helpers/batch';
import type { OperationHandler } from '../types';
import { callEachImport, importId } from './inputs';

export const description: INodeProperties[] = showFor('import', ['cancel'], [importId]);

/** An import that has ended already is a success with `cancellation: already_final`. */
export const execute: OperationHandler = async function () {
	return outputItems(await callEachImport(this, 'POST', '/cancel'), (result) => deepCopy(result));
};
