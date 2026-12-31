/**
 * Adds the ID behind any entry whose name appears more than once in the list, or behind every
 * entry when this is only one page of a longer list.
 */
export function uniqueNames<T extends { name: string; value: string | number | boolean }>(
	entries: readonly T[],
	isPart = false,
): T[] {
	const counts = new Map<string, number>();
	if (!isPart) {
		for (const { name } of entries) counts.set(name, (counts.get(name) ?? 0) + 1);
	}
	return entries.map((entry) =>
		isPart || (counts.get(entry.name) ?? 0) > 1
			? { ...entry, name: `${entry.name} (${entry.value})` }
			: entry,
	);
}
