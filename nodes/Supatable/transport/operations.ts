import type { OperationId } from '../generated/contract';
import { OPERATIONS } from '../generated/contract';

type Route = { id: OperationId; method: string; parts: string[] };

const partsOf = (path: string) => path.split('/').slice(1);
const isParameter = (part: string) => part.startsWith('{');
const parameters = ({ parts }: Route) => parts.filter(isParameter).length;

/** Fixed addresses come before those with parameters, so `/rows/query` is never read as a row ID. */
const ROUTES: Route[] = (Object.keys(OPERATIONS) as OperationId[])
	.map((id) => ({ id, method: OPERATIONS[id].method, parts: partsOf(OPERATIONS[id].path) }))
	.sort((one, two) => parameters(one) - parameters(two));

/** The operation of the contract behind a method and a path, undefined when there is none. */
export function operationIdOf(method: string, path: string): OperationId | undefined {
	const sent = partsOf(path);
	return ROUTES.find(
		(route) =>
			route.method === method &&
			route.parts.length === sent.length &&
			route.parts.every((part, index) => isParameter(part) || part === sent[index]),
	)?.id;
}

/** A read or a change that gives the same result twice. All other calls need an idempotency key. */
export const isNatural = (id: OperationId | undefined): boolean =>
	id !== undefined && OPERATIONS[id].repeat === 'natural';
