import { readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import type { IConnections, INode } from 'n8n-workflow';
import { readPackageFile } from '../../helpers/source.mts';

export type Example = {
	file: string;
	name: string;
	nodes: INode[];
	connections: IConnections;
	active: boolean;
	pinData: object;
};

const folder = new URL('../../../examples/', import.meta.url);

export const exampleFiles = (): string[] =>
	readdirSync(folder)
		.filter((name) => name.endsWith('.json'))
		.sort();

export const examples = (): Example[] =>
	exampleFiles().map((file) => ({
		...(JSON.parse(readPackageFile(`examples/${file}`)) as Omit<Example, 'file'>),
		file,
	}));

/** What earlier steps gave, by the name of the step. */
type Earlier = Record<string, object[]>;

const asItems = (list: object[] = []) => ({
	all: () => list.map((json) => ({ json })),
	item: { json: list[0] ?? {} },
});

/** Gives an expression the items of a step, as n8n does. It has only `$json`, `$input` and `$()`. */
export function evaluated(expression: string, items: object[], earlier: Earlier = {}): string {
	const context = {
		$json: items[0],
		$input: asItems(items),
		$: (step: string) => asItems(earlier[step]),
	};
	return expression
		.replace(/^=/, '')
		.replace(/\{\{([\s\S]+?)\}\}/g, (_, code: string) => String(runInNewContext(code, context)));
}
