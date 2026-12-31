import type { IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { apiPath } from '../../transport';
import { rowIdOf, rowsPath } from './read';

/** Address of the links that one field of one row has. */
export function linksPath(ctx: IExecuteFunctions, itemIndex: number): string {
	const fieldId = String(ctx.getNodeParameter('fieldId', itemIndex, '') ?? '').trim();
	if (!fieldId) {
		throw new NodeOperationError(ctx.getNode(), 'No link field is chosen', {
			description: 'Choose a field that links rows, or check the expression that gives its ID.',
			itemIndex,
		});
	}
	const row = apiPath`/${rowIdOf(ctx, itemIndex)}/links/${fieldId}`;
	return `${rowsPath(ctx, itemIndex)}${row}`;
}
