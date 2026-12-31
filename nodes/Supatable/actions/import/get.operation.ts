import type { INodeProperties } from 'n8n-workflow';
import { showFor } from '../../descriptions/common';
import type { Import } from '../../generated/contract';
import { outputItems, resultsOf } from '../../helpers/batch';
import { apiRequest } from '../../transport';
import { eachItemOnce } from '../run/once';
import type { OperationHandler } from '../types';
import { hintAtFailures, hintAtOpenImports } from './hints';
import { importId, importPath } from './inputs';
import { outputProperties, readOutput, shownImport } from './output';

export const description: INodeProperties[] = showFor(
	'import',
	['get'],
	[importId, ...outputProperties],
);

export const execute: OperationHandler = async function () {
	const outputs: Array<ReturnType<typeof readOutput>> = [];
	const outcomes = await eachItemOnce(
		this,
		(itemIndex) => {
			outputs[itemIndex] = readOutput(this, itemIndex);
			return { path: importPath(this, itemIndex) };
		},
		async ({ path }, itemIndex) => await apiRequest(this, { method: 'GET', path, itemIndex }),
	);
	const imports = resultsOf(outcomes) as Import[];
	hintAtFailures(this, imports);
	hintAtOpenImports(this, imports);
	return outputItems(outcomes, (result, itemIndex) => shownImport(result, outputs[itemIndex]));
};
