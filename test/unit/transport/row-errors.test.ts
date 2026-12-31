import { describe, expect, it } from 'vitest';
import { apiError, entriesByRow, problemOfRow } from '../../../nodes/Supatable/helpers/errors';
import { executeContext, problem } from '../../helpers/index.mts';

const node = executeContext().context.getNode();

describe('errors that name rows', () => {
	const two = problem('validation_failed', {
		detail: '2 cells cannot be written.',
		errors: [
			{ code: 'number.invalid', pointer: '#/rows/1/fields/Net%20price', detail: 'Enter a number.' },
			{ code: 'date.invalid', pointer: '#/rows/3/fields/f_a~1b', detail: 'Enter a date.' },
			{ code: 'cell.required', pointer: '#/rows/3/fields/Name', detail: 'Enter a value.' },
		],
	});

	it('gives the first entry with its field and counts the others', () => {
		const { description } = apiError(node, two);
		expect(description).toContain('2 cells cannot be written.');
		expect(description).toContain('Net price: Enter a number. (and 2 more)');
	});

	it('says a text only once when the API gives it twice', () => {
		const detail = 'Enter a number.';
		const errors = [{ code: 'number.invalid', pointer: '#/rows/0/fields/Price', detail }];
		const { description } = apiError(node, problem('validation_failed', { detail, errors }));
		expect(description).toMatch(/^Price: Enter a number\. Code:/);
	});

	it('takes the item from the pointer', () => {
		const error = apiError(node, two, { itemIndexes: [10, 11, 12, 13] });
		expect(error.context.itemIndex).toBe(11);
	});

	it('keeps the item of the request when the pointer names no row', () => {
		const single = problem('version_conflict', {
			errors: [
				{ code: 'version_conflict', pointer: '#/if_version', detail: 'Version 3 expected.' },
			],
		});
		const error = apiError(node, single, { itemIndex: 5, itemIndexes: [10, 11] });
		expect(error.context.itemIndex).toBe(5);
		expect(error.description).toContain('if_version: Version 3 expected.');
	});

	it('groups the entries by row and makes the error of one row', () => {
		expect([...entriesByRow(two).keys()]).toEqual([1, 3]);
		const { description } = apiError(node, problemOfRow(two, 3), { itemIndex: 13 });
		expect(description).toContain('f_a/b: Enter a date. (and 1 more)');
		expect(description).not.toContain('Enter a number.');
	});

	it('finds rows in a list of IDs as well', () => {
		const wrong = problem('validation_failed', {
			errors: [{ code: 'invalid', pointer: '#/row_ids/7', detail: 'Not an ID.' }],
		});
		expect([...entriesByRow(wrong).keys()]).toEqual([7]);
	});

	it('names a wrong parameter and survives a pointer with a wrong escape', () => {
		const entries = [
			{ code: 'parameter.invalid', parameter: 'limit', detail: 'At most 100.' },
			{ code: 'cell.unknown', pointer: '#/rows/0/fields/100%', detail: 'No such field.' },
		];
		const texts = entries.map(
			(entry) => apiError(node, problem('validation_failed', { errors: [entry] })).description,
		);
		expect(texts[0]).toContain('limit: At most 100.');
		expect(texts[1]).toContain('100%: No such field.');
	});
});
