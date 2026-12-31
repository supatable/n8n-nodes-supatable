import { describe, expect, it } from 'vitest';
import {
	changedFieldBody,
	newFieldBody,
	newLinkBody,
} from '../../../nodes/Supatable/actions/field/body';

describe('a new field', () => {
	it('sends nothing for settings that are empty', () => {
		expect(newFieldBody({})).toEqual({});
		expect(newFieldBody({ description: '', pattern: '', choices: {} })).toEqual({});
	});

	it('keeps 0 and false', () => {
		expect(newFieldBody({ minimum: 0, required: false, allowNewChoices: false })).toEqual({
			validation: { min: 0 },
			required: false,
			allow_new_choices: false,
		});
	});

	it('sends all rules and the choices in their order', () => {
		const choices = {
			values: [
				{ label: 'B', color: '' },
				{ label: 'A', color: 'red' },
			],
		};
		expect(newFieldBody({ minimum: 1, maximum: 9, pattern: '^a', choices })).toEqual({
			validation: { min: 1, max: 9, pattern: '^a' },
			choices: [{ label: 'B' }, { label: 'A', color: 'red' }],
		});
	});
});

describe('a changed field', () => {
	it('clears the description and the rules with null', () => {
		expect(changedFieldBody({ description: '', removeRules: true })).toEqual({
			description: null,
			validation: null,
		});
	});

	it.each([{ minimum: 1 }, { maximum: 9 }, { pattern: '^a$' }])(
		'refuses Remove Rules with Minimum, Maximum or Pattern: %j',
		(rule) => {
			expect(() => changedFieldBody({ removeRules: true, ...rule })).toThrow(
				'Remove Rules cannot be used with Minimum, Maximum or Pattern',
			);
		},
	);

	it('tells keep color, no color and a new color apart', () => {
		const values = [
			{ id: 'opt_1', label: 'One', color: '' },
			{ id: 'opt_2', label: '', color: 'none' },
			{ id: '', label: 'New', color: 'teal' },
		];
		expect(changedFieldBody({ choices: { values } })).toEqual({
			choices: [
				{ id: 'opt_1', label: 'One' },
				{ id: 'opt_2', color: null },
				{ label: 'New', color: 'teal' },
			],
		});
	});

	it('is empty when nothing was added', () => {
		expect(changedFieldBody({ removeRules: false })).toEqual({});
	});

	it.each(['', ' ', null, undefined, 'many'])('refuses blank or non-numeric limits: %j', (bad) => {
		expect(() => newFieldBody({ minimum: bad })).toThrow('Minimum must be a number');
		expect(() => newFieldBody({ maximum: bad })).toThrow('Maximum must be a number');
		expect(() => changedFieldBody({ minimum: bad })).toThrow('Minimum must be a number');
		expect(() => changedFieldBody({ maximum: bad })).toThrow('Maximum must be a number');
	});

	it('refuses a blank added link branch', () => {
		expect(() => newLinkBody('cfg_1', { linkBranchId: '' })).toThrow(
			'Linked Table Branch is empty',
		);
	});
});
