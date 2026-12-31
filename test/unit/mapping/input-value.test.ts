import type { IDataObject, INodeParameters } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import type { MappingOptions } from '../../../nodes/Supatable/helpers/mapping';
import { mapRow, ROW_ID } from '../../../nodes/Supatable/helpers/mapping';
import { executeContext } from '../../helpers/index.mts';
import { automatic, column } from './support';

function map(parameters: INodeParameters, options: MappingOptions, json: IDataObject) {
	const { context } = executeContext({
		server: 'http://127.0.0.1:9/v1',
		credentials: {},
		parameters,
		items: [{ json }],
	});
	return mapRow(context, 0, options);
}

describe('inputValue with a table field named Row ID', () => {
	it('keeps an empty string for a text field named Row ID', () => {
		const schema = [
			column(ROW_ID, { displayName: 'Row ID' }),
			column('f_row_id', { displayName: 'Row ID', fieldType: 'text', type: 'string' }),
		];
		const mapped = map(automatic(schema, [ROW_ID]), { operation: 'update' }, {
			id: 'itm_1',
			'Row ID': '',
		});
		expect(mapped).toEqual({
			rowId: 'itm_1',
			fields: { 'Row ID': '' },
			match: {},
			matchOn: [],
		});
	});

	it('normalizes a date field named Row ID instead of matching the synthetic ROW_ID entry', () => {
		const schema = [
			column(ROW_ID, { displayName: 'Row ID' }),
			column('f_row_id', { displayName: 'Row ID', fieldType: 'date', type: 'dateTime' }),
		];
		const mapped = map(automatic(schema, [ROW_ID]), { operation: 'upsert' }, {
			id: 'itm_1',
			'Row ID': '2026-12-24T00:00:00',
		});
		expect(mapped.fields).toEqual({ 'Row ID': '2026-12-24' });
	});
});
