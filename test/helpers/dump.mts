import { inspect } from 'node:util';

/** Everything a value holds, hidden parts and causes included, to prove that a key is not in it. */
export const dump = (value: unknown): string =>
	inspect(value, { depth: Infinity, showHidden: true, maxStringLength: Infinity });

/** The error of a promise that has to fail. Those of n8n say what to do in their description. */
export async function failureOf(
	work: Promise<unknown>,
): Promise<Error & { description?: string | null }> {
	try {
		await work;
	} catch (error) {
		if (error instanceof Error) return error;
	}
	throw new Error('This had to fail with an error.');
}
