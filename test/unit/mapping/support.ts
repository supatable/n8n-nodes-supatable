import type { IDataObject, ILoadOptionsFunctions, INodeParameters } from 'n8n-workflow';
import type { Field } from '../../../nodes/Supatable/generated/contract';
import type { MapperField } from '../../../nodes/Supatable/helpers/mapping';

const TEXT_OPS: Field['filter_ops'] = ['contains', 'eq', 'neq', 'empty', 'not_empty'];

export function field(id: string, more: Partial<Field> = {}): Field {
	return {
		id,
		name: id,
		type: 'text',
		description: null,
		required: false,
		writable: true,
		filterable: true,
		filter_ops: TEXT_OPS,
		sortable: true,
		is_key: false,
		choices: [],
		allow_new_choices: false,
		validation: null,
		link: null,
		...more,
	};
}

export function column(id: string, more: Partial<MapperField> = {}): MapperField {
	return {
		id,
		displayName: id,
		required: false,
		defaultMatch: false,
		display: true,
		type: 'string',
		...more,
	};
}

/** The value of the mapper as n8n saves it, with expressions already resolved. */
export function mapper(
	value: IDataObject | null,
	schema: MapperField[] = [],
	matchingColumns: string[] = [],
	mappingMode = 'defineBelow',
): INodeParameters {
	const columns = { mappingMode, value, matchingColumns, schema };
	return { columns } as unknown as INodeParameters;
}

export const automatic = (schema: MapperField[] = [], matchingColumns: string[] = []) =>
	mapper(null, schema, matchingColumns, 'autoMapInputData');

/** n8n resolves `&field` to the field of the same rule. The shared fake has no such paths. */
export function inRule(context: ILoadOptionsFunctions, value: string): ILoadOptionsFunctions {
	return new Proxy(context, {
		get(target, name, receiver) {
			if (name !== 'getCurrentNodeParameter') return Reflect.get(target, name, receiver);
			return (path: string, ...more: []) =>
				path === '&field' ? value : target.getCurrentNodeParameter(path, ...more);
		},
	});
}
