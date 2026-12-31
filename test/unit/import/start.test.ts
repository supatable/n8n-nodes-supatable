import type { INodeParameters } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execute } from '../../../nodes/Supatable/actions/import/start.operation';
import { CHUNK_SUFFIX, MAX_REQUEST_KEY } from '../../../nodes/Supatable/helpers/requestKeys';
import type { StubServer } from '../../helpers/index.mts';
import { executeContext, failureOf, startStub } from '../../helpers/index.mts';

let api: StubServer;

beforeEach(async () => {
	api = await startStub();
});
afterEach(async () => await api.close());

const LIMITS = { body: { limits: { rows_per_import: 2, request_bytes: 10_000 } } };
const COLUMNS = {
	mappingMode: 'autoMapInputData',
	value: null,
	matchingColumns: [],
	schema: [],
};

function start(requestKey: string, continueOnFail = false) {
	const { context } = executeContext({
		...api.connection(),
		items: [{ Company: 'One' }, { Company: 'Two' }, { Company: 'Three' }],
		continueOnFail,
		parameters: {
			tableId: 'cfg_1234',
			mode: 'create',
			columns: COLUMNS,
			options: { requestKey },
		} as unknown as INodeParameters,
	});
	return execute.call(context, context.getInputData());
}

describe('Import: Start request key', () => {
	it('throws a NodeOperationError with its message, description and item index when a split Request Key is refused', async () => {
		api.reply(LIMITS);
		const error = await failureOf(start('a'.repeat(MAX_REQUEST_KEY - 5)));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error).toMatchObject({
			message: 'Request Key is too long to split into several imports',
			description: expect.stringContaining(CHUNK_SUFFIX),
			context: { itemIndex: 2 },
		});
		expect(api.requests.filter(({ method }) => method === 'POST')).toEqual([]);
	});

	it('returns paired error items for every item in the group when Continue On Fail is enabled', async () => {
		api.reply(LIMITS);
		const outputs = await start('a'.repeat(MAX_REQUEST_KEY - 5), true);
		expect(outputs).toEqual(
			[0, 1, 2].map((item) => ({
				json: {
					error: 'Request Key is too long to split into several imports',
					message: expect.stringContaining(CHUNK_SUFFIX),
				},
				pairedItem: { item },
			})),
		);
		expect(api.requests.filter(({ method }) => method === 'POST')).toEqual([]);
	});
});
