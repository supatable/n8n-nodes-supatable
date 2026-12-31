import type { INodeProperties, INodePropertyCollection, INodePropertyOptions } from 'n8n-workflow';
import { NodeHelpers } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { handlerOf, properties, RESOURCES } from '../../../nodes/Supatable/actions';
import { branch, fieldKeys, fields } from '../../../nodes/Supatable/descriptions/common';
import { viewLocator } from '../../../nodes/Supatable/descriptions/locators';
import { Supatable } from '../../../nodes/Supatable/Supatable.node';
import { executeContext, failureOf } from '../../helpers/index.mts';
import { readPackageFile } from '../../helpers/source.mts';

const node = new Supatable();
const { description, methods } = node;

/** The property and everything inside its collections. */
function withInner(property: INodeProperties): INodeProperties[] {
	const inner = (property.options ?? []).flatMap((option) => {
		if ('values' in option) return (option as INodePropertyCollection).values;
		return 'type' in option ? [option as INodeProperties] : [];
	});
	return [property, ...inner.flatMap(withInner)];
}

const operationsOf = (resource: string) =>
	(properties.find(
		(item) =>
			item.name === 'operation' && item.displayOptions?.show?.resource?.includes(resource) === true,
	)?.options ?? []) as INodePropertyOptions[];

it('the switch of a delete says that nobody sees the impact before', () => {
	const switches = properties.filter(({ name }) => name === 'confirmed');
	expect(switches).toHaveLength(3);
	for (const { description: help } of switches) {
		expect(help).toContain('reads what would be lost and deletes at once');
	}
});

describe('the registry', () => {
	it('has a handler for each operation of the list and no other', () => {
		for (const [resource, { operations }] of Object.entries(RESOURCES)) {
			const values = operationsOf(resource).map(({ value }) => value);
			expect(values.sort()).toEqual(Object.keys(operations).sort());
		}
	});

	it('names an operation it does not have', async () => {
		const { context } = executeContext({ parameters: { resource: 'table', operation: 'burn' } });
		const error = await failureOf(node.execute.call(context));
		expect(error.message).toBe('This node has no operation "burn" of "table"');
		expect(() => handlerOf(context.getNode(), 'none', 'get')).toThrow(/of "none"/);
	});

	it('marks reads as reads, and only changes that are safe to repeat as idempotent', () => {
		const all = Object.keys(RESOURCES).flatMap((resource) =>
			operationsOf(resource).map(({ value, annotations, action }) => ({
				name: `${resource}.${value}`,
				action,
				...annotations,
			})),
		);
		const named = (test: (item: (typeof all)[number]) => boolean) =>
			all.filter(test).map(({ name }) => name);
		for (const { effect, destructive, idempotent, action } of all) {
			expect([typeof effect, typeof destructive, typeof idempotent]).toEqual([
				'string',
				'boolean',
				'boolean',
			]);
			expect(action).toBeTruthy();
		}
		const reads = named(({ name }) => /\.(?:count|estimate|get(?:[A-Z]\w*)?)$/.test(name));
		expect(named(({ effect }) => effect === 'read')).toEqual(reads);
		expect(named(({ idempotent }) => idempotent === true).sort()).toEqual(
			[
				...reads,
				'field.delete',
				'import.cancel',
				'row.changeLinks',
				'row.delete',
				'row.restore',
				'row.update',
				'run.cancel',
				'run.pause',
				'run.resume',
				'run.undo',
				'table.delete',
				'table.restore',
				'table.update',
				'view.delete',
				'view.update',
				'workbook.delete',
			].sort(),
		);
	});
});

describe('the description', () => {
	it('uses only methods that exist', () => {
		const shared = [branch, fields, fieldKeys, viewLocator];
		const all = [...properties, ...shared].flatMap(withInner);
		const lists = all.flatMap(({ modes = [] }) =>
			modes.flatMap(({ typeOptions }) => typeOptions?.searchListMethod ?? []),
		);
		const options = all.flatMap(({ typeOptions }) => typeOptions?.loadOptionsMethod ?? []);
		expect(new Set(lists)).toEqual(new Set(Object.keys(methods.listSearch)));
		expect(options.length).toBeGreaterThan(0);
		expect(Object.keys(methods.loadOptions)).toEqual(expect.arrayContaining([...new Set(options)]));
	});

	it('asks before it deletes a field, a table or a workbook, and starts with no', () => {
		const switches = properties.filter(({ name }) => name === 'confirmed');
		const places = switches.map(({ displayOptions }) => [
			displayOptions?.show?.resource?.[0],
			displayOptions?.show?.operation?.[0],
		]);
		expect(places).toEqual([
			['field', 'delete'],
			['table', 'delete'],
			['workbook', 'delete'],
		]);
		for (const item of switches) {
			expect(item.default).toBe(false);
			expect(item.displayName).toBe('I Understand That This Deletes Data');
		}
	});

	it('shows for each operation every name only once', () => {
		for (const [resource, { operations }] of Object.entries(RESOURCES)) {
			for (const operation of Object.keys(operations)) {
				const values = { resource, operation, returnAll: false };
				const shown = properties.filter((item) =>
					NodeHelpers.displayParameter(values, item, null, description),
				);
				const names = shown.map(({ name }) => name);
				expect(new Set(names).size).toBe(names.length);
			}
		}
	});

	it('works as a tool and fits its codex file', () => {
		const codex = JSON.parse(readPackageFile('nodes/Supatable/Supatable.node.json')) as {
			node: string;
			nodeVersion: string;
		};
		expect(description.usableAsTool).toBe(true);
		expect(codex.node).toBe(`n8n-nodes-supatable.${description.name}`);
		expect(codex.nodeVersion).toBe(`${String(description.version)}.0`);
	});

	it('shows the settings of a new field only for the types that have them', () => {
		const settingsOf = (type: string) => {
			const parameters = {
				resource: 'field',
				operation: 'create',
				type,
				additionalFields: {
					choices: {},
					inverseName: 'Owns',
					multiple: false,
					pattern: 'a',
					minimum: 1,
					required: true,
				},
			};
			const full = NodeHelpers.getNodeParameters(
				properties,
				parameters,
				true,
				false,
				null,
				description,
			);
			return Object.keys(full?.additionalFields ?? {}).sort();
		};
		expect(settingsOf('text')).toEqual(['minimum', 'pattern', 'required']);
		expect(settingsOf('select')).toEqual(['choices', 'required']);
		expect(settingsOf('date')).toEqual(['required']);
		expect(settingsOf('relation')).toEqual(['inverseName', 'multiple']);
	});

	it('offers for the sort of a view only what a view can keep', () => {
		const text = JSON.stringify(
			properties.filter(({ name }) => /^(additional|update)Fields$/.test(name)),
		);
		expect(text.match(/"loadOptionsMethod":"getViewSortFields"/g)).toHaveLength(2);
		expect(text).not.toContain('getSortableFields');
		expect(text.match(/A view cannot sort by Updated At/g)).toHaveLength(2);
	});
});
