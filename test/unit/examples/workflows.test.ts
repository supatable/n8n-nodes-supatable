import type { INode, INodeParameters, ResourceMapperValue } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import type { Example } from './files.mts';
import { evaluated, examples } from './files.mts';
import { BUILTIN, OURS, parameterProblems, shapeProblems } from './shapes.mts';

const all = examples();
const steps = all.flatMap(({ file, nodes }) =>
	nodes.map((node): [string, INode] => [`${file}: ${node.name}`, node]),
);
const ofType = (known: object) => steps.filter(([, { type }]) => type in known);
const nodeOf = (file: string, name: string): INode => {
	const node = all.find((item) => item.file === file)?.nodes.find((item) => item.name === name);
	if (!node) throw new Error(`${file} has no step "${name}".`);
	return node;
};

/** Every connection as [from, output, to]. */
const linksOf = ({ connections }: Example): [string, number, string][] =>
	Object.entries(connections).flatMap(([from, { main = [] }]) =>
		main.flatMap((targets, output) =>
			(targets ?? []).map(({ node }): [string, number, string] => [from, output, node]),
		),
	);

describe('the steps of the examples', () => {
	it('are nodes of this package or nodes we looked up, and every node of ours is shown', () => {
		const types = new Set(steps.map(([, { type }]) => type));
		const known = { ...OURS, ...BUILTIN.nodes };
		expect([...types].filter((type) => !(type in known))).toEqual([]);
		expect(Object.keys(OURS).filter((type) => !types.has(type))).toEqual([]);
		expect(Object.keys(BUILTIN.nodes).filter((type) => !types.has(type))).toEqual([]);
	});

	it.each(ofType(OURS))('%s has a version and parameters that exist', (_, node) => {
		const description = OURS[node.type];
		expect([description.version].flat()).toContain(node.typeVersion);
		expect(parameterProblems(node, description)).toEqual([]);
		expect(Object.keys(node.credentials ?? {})).toEqual(['supatableApi']);
	});

	it.each(ofType(BUILTIN.nodes))('%s has a version and parameters that exist', (_, node) => {
		const { versions, credentials, parameters } = BUILTIN.nodes[node.type];
		expect(versions).toContain(node.typeVersion);
		expect(shapeProblems(node.parameters, parameters)).toEqual([]);
		expect(credentials).toEqual(expect.arrayContaining(Object.keys(node.credentials ?? {})));
	});

	it('map and match only columns of their own list', () => {
		const mappers = ofType(OURS).flatMap(([, { parameters }]) =>
			parameters.columns
				? [{ ...(parameters.columns as unknown as ResourceMapperValue), of: parameters.operation }]
				: [],
		);
		expect(mappers.length).toBeGreaterThan(0);
		for (const { schema, matchingColumns, value, of } of mappers) {
			const usable = schema.filter((column) => column.canBeUsedToMatch).map(({ id }) => id);
			expect(matchingColumns.length > 0).toBe(of !== 'create');
			expect(usable).toEqual(expect.arrayContaining(matchingColumns));
			const ids = schema.map(({ id }) => id);
			expect(ids).toEqual(expect.arrayContaining(Object.keys(value ?? {})));
			if (of === 'upsert') {
				const matchedTypes = ['text', 'url', 'number', 'date', 'datetime', 'select'];
				for (const column of schema) {
					const fieldType = (column as { fieldType?: string }).fieldType;
					const expected =
						column.id === 'id' || (!column.readOnly && fieldType !== undefined && matchedTypes.includes(fieldType));
					expect(column.canBeUsedToMatch).toBe(expected);
				}
			}
		}
	});
});

describe('the check itself', () => {
	const change = (node: INode, more: INodeParameters): INode => ({
		...node,
		parameters: { ...node.parameters, ...more },
	});

	it('finds a parameter of ours that is unknown, hidden, missing or no choice', () => {
		const start = nodeOf('enrich-new-rows.json', 'Start the enrichment');
		const problems = (more: INodeParameters) =>
			parameterProblems(change(start, more), OURS[start.type]);
		expect(problems({ rowsIds: 'a' })).toEqual(['rowsIds: unknown or not shown']);
		expect(problems({ filterBy: 'view' })).toEqual(['filterBy: unknown or not shown']);
		expect(problems({ options: { requestKeys: 'a' } })).toHaveLength(1);
		expect(problems({ rowIds: '' })).toHaveLength(1);
		expect(problems({ writeMode: 'replace' })).toHaveLength(1);
	});

	it('finds a wrong parameter of a node of n8n', () => {
		const { type, parameters } = nodeOf('new-row-to-message.json', 'Post the row');
		const problems = (more: INodeParameters) =>
			shapeProblems({ ...parameters, ...more }, BUILTIN.nodes[type].parameters);
		expect(problems({ channel: '#a' })).toEqual(['channel: unknown']);
		expect(problems({ select: 'team' })).toEqual(['select: "team" is not a choice']);
	});
});

describe('the examples as files', () => {
	it.each(all.map((item): [string, Example] => [item.file, item]))(
		'%s can be imported and is off',
		(_, example) => {
			const { nodes, active, pinData } = example;
			expect([active, pinData]).toEqual([false, {}]);
			expect(new Set(nodes.map(({ name }) => name)).size).toBe(nodes.length);
			expect(new Set(nodes.map(({ id }) => id)).size).toBe(nodes.length);
			const links = linksOf(example);
			const names = nodes.map(({ name }) => name);
			for (const [from, , to] of links) {
				expect(names).toContain(from);
				expect(names).toContain(to);
			}
			const reached = new Set(links.map(([, , to]) => to));
			const starts = nodes.filter(
				({ name, type }) => !reached.has(name) && !type.endsWith('.stickyNote'),
			);
			expect(starts.length).toBeGreaterThan(0);
			expect(starts.filter(({ type }) => !/(?:Trigger|\.webhook)$/.test(type))).toEqual([]);
		},
	);

	it('use a second output only on a step that goes on after errors', () => {
		const seconds = all.flatMap((example) =>
			linksOf(example)
				.filter(([, output]) => output > 0)
				.map(([from, output]) => ({ output, onError: nodeOf(example.file, from).onError })),
		);
		expect(seconds).toHaveLength(2);
		for (const second of seconds) {
			expect(second).toEqual({ output: 1, onError: 'continueErrorOutput' });
		}
	});

	it('hold no key, no ID of a credential and no address of an n8n', () => {
		for (const { nodes } of all) {
			expect(JSON.stringify(nodes)).not.toMatch(/\bsak_|\bwhsec_|xox[a-z]-|webhook\//);
			const credentials = nodes.flatMap((node) => Object.values(node.credentials ?? {}));
			expect(credentials.filter((item) => Object.keys(item).join() !== 'name')).toEqual([]);
		}
	});
});

describe('the expressions of the examples', () => {
	const event = { event_id: 'evt_1', row_id: 'itm_1' };
	const text = (file: string, name: string, items: object[], parameter = 'text') =>
		evaluated(String(nodeOf(file, name).parameters[parameter]), items);

	it('name one change by its event and its row, and a run by its event', () => {
		const key = (file: string) => text(file, 'Skip repeated events', [event], 'dedupeValue');
		expect(key('new-row-to-message.json')).toBe('evt_1:itm_1');
		expect(key('enriched-rows-to-message.json')).toBe('evt_1');
	});

	it('post a row, also one that is gone by then', () => {
		const post = (item: object) => text('new-row-to-message.json', 'Post the row', [item]);
		const row = { fields: { Company: 'Northwind', Website: null } };
		expect(post({ ...event, row })).toBe('New company: Northwind\nWebsite: not known');
		expect(post(event)).toBe('New company: itm_1\nWebsite: not known');
	});

	it('say how many lines were refused and why the first one was', () => {
		const error = { error: 'The request is not valid.', message: 'Stage: no choice' };
		const expression = String(nodeOf('sheet-to-table.json', 'Report refused lines').parameters.text);
		expect(evaluated(expression, [error, error], { 'Read the sheet': [{ row_number: 7 }] })).toBe(
			'2 lines of the sheet were refused. The first is line 7: The request is not valid. Stage: no choice',
		);
	});

	it('say how many entries of a list were refused, also when the first has no name', () => {
		const error = { error: 'The request is not valid.', message: 'Employees: Enter a number.' };
		const expression = String(nodeOf('bulk-import.json', 'Report refused entries').parameters.text);
		const report = (item: object) =>
			evaluated(expression, [error], { 'One item for each company': [item] });
		const reason = 'The request is not valid. Employees: Enter a number.';
		expect(report({ name: 'Northwind' })).toBe(
			`Refused entries of the list: 1. The first is Northwind: ${reason}`,
		);
		expect(report({})).toContain('The first is without a name: ');
	});

	it('report the runs of one day, and a day without runs', () => {
		const { parameters } = nodeOf('daily-run-report.json', 'Post the report');
		const run = { enrichment_name: 'Find employee count', status: 'completed', rows_processed: 4 };
		const day = 24 * 60 * 60_000;
		const runs = [day / 2, day * 2].map((age, index) => ({
			...run,
			error_count: index,
			created_at: new Date(Date.now() - age).toISOString(),
		}));
		const report = (list: object[], metered: boolean) =>
			evaluated(String(parameters.text), [{ meters: { data_credits: { remaining: 80, metered } } }], {
				'Get the last runs': list,
			});
		expect(report(runs, true)).toBe(
			'Runs of the last 24 hours\nFind employee count: completed, 4 rows, 0 errors\nData credits left: 80',
		);
		// "Always Output Data" gives one empty item.
		expect(report([{}], false)).toBe(
			'Runs of the last 24 hours\nNo runs.\nData credits left: not available',
		);
	});
});

describe('examples with many rows', () => {
	const find = (file: string, name: string) => nodeOf(file, name).parameters;

	it('import a list that can be sent again after some entries were refused', () => {
		const { parameters, onError, retryOnFail } = nodeOf('bulk-import.json', 'Create the rows');
		const { matchingColumns } = parameters.columns as unknown as ResourceMapperValue;
		expect([parameters.operation, matchingColumns]).toEqual(['upsert', ['f_website']]);
		expect(onError).toBe('continueErrorOutput');
		// n8n repeats the whole step when the first entry is refused, which cannot help.
		expect(retryOnFail).toBeUndefined();
	});

	it('read all rows of the run that ended, and no others', () => {
		const file = 'enriched-rows-to-message.json';
		const { returnAll, limit, options } = find(file, 'Find the filled rows');
		expect([returnAll, limit]).toEqual([true, undefined]);
		const { runId } = options as { runId: string };
		expect(evaluated(runId, [{ id: 'run_1', event_id: 'evt_1' }])).toBe('run_1');
	});

	it('start one run for the empty rows of two days, the oldest first', () => {
		const file = 'enrich-rows-on-schedule.json';
		const { limit, filterRules, options } = find(file, 'Find the empty rows');
		// More rows than a run can have would start a second run, which such a plan refuses.
		expect(limit).toBe(1000);
		const { rule } = filterRules as { rule: { field: string; op: string; value: string }[] };
		const [created, empty] = rule;
		expect(empty).toEqual({ field: 'f_employees', op: 'empty' });
		expect([created.field, created.op]).toEqual(['created_at', 'on_or_after']);
		const age = Date.now() - Date.parse(evaluated(created.value, [{}]));
		expect(Math.round(age / 60_000)).toBe(2 * 24 * 60);
		const sort = { rule: [{ field: 'created_at', direction: 'asc' }] };
		expect(options).toEqual({ sort, statuses: ['active'] });
		const start = find(file, 'Start one run for all');
		expect(evaluated(String(start.rowIds), [{ id: 'itm_1' }])).toBe('itm_1');
	});
});
