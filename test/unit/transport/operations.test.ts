import { describe, expect, it } from 'vitest';
import type { OperationId } from '../../../nodes/Supatable/generated/contract';
import { OPERATIONS } from '../../../nodes/Supatable/generated/contract';
import { isNatural, operationIdOf } from '../../../nodes/Supatable/transport/operations';

describe('the operation behind an address', () => {
	it.each(Object.keys(OPERATIONS) as OperationId[])('finds %s', (id) => {
		const { method, path } = OPERATIONS[id];
		expect(operationIdOf(method, path.replace(/\{\w+\}/g, 'any_1'))).toBe(id);
	});

	it('knows nothing outside the contract', () => {
		expect(operationIdOf('GET', '/tables/cfg_1/unknown')).toBeUndefined();
		expect(operationIdOf('PUT', '/me')).toBeUndefined();
		expect(isNatural(undefined)).toBe(false);
	});

	it('calls neither a start nor a create natural', () => {
		const ids: OperationId[] = ['startRun', 'retryRun', 'createRows', 'updateRows', 'testWebhook'];
		expect(ids.filter(isNatural)).toEqual([]);
	});
});
