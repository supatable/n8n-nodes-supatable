import type { INode } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

function formatAllowed(allowed: readonly string[]): string {
	const quoted = allowed.map((value) => `"${value}"`);
	if (quoted.length <= 1) return quoted[0] ?? '';
	return `${quoted.slice(0, -1).join(', ')} or ${quoted[quoted.length - 1]}`;
}

/** Checks that a parameter holds one of the allowed values, refusing unknown values before sending. */
export function choiceOf<T extends string>(
	node: INode,
	label: string,
	value: unknown,
	allowed: readonly T[],
	{ itemIndex, message, hint }: { itemIndex?: number; message?: string; hint?: string } = {},
): T {
	if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
		return value as T;
	}
	const choices = `Choose ${formatAllowed(allowed)}.`;
	throw new NodeOperationError(node, message ?? `${label} is not valid`, {
		description: hint ? `${choices} ${hint}` : choices,
		itemIndex,
	});
}
