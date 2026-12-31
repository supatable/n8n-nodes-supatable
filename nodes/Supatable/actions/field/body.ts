import type { INode } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import type {
	ChoiceInput,
	Color,
	FieldCreate,
	FieldLinkCreate,
	FieldUpdate,
	FieldValidation,
} from '../../generated/contract';

export type ChoiceSetting = { id?: string; label?: string; color?: string };

export type FieldSettings = {
	allowNewChoices?: boolean;
	choices?: { values?: ChoiceSetting[] };
	description?: string;
	inverseMultiple?: boolean;
	inverseName?: string;
	linkBranchId?: unknown;
	maximum?: unknown;
	minimum?: unknown;
	multiple?: boolean;
	name?: string;
	pattern?: string;
	removeRules?: boolean;
	required?: boolean;
};

export type ErrorPlace = { node: INode; itemIndex?: number };

type Shared = Pick<FieldCreate, 'required' | 'allow_new_choices'> & {
	validation?: FieldValidation;
};

function refuse(place: ErrorPlace | undefined, message: string, description: string): never {
	if (place) {
		throw new NodeOperationError(place.node, message, { description, itemIndex: place.itemIndex });
	}
	throw new Error(message);
}

function numberSetting(place: ErrorPlace | undefined, label: string, value: unknown): number {
	const isText = typeof value === 'string' && value.trim() !== '';
	const amount = typeof value === 'number' || isText ? Number(value) : NaN;
	if (Number.isFinite(amount)) return amount;
	return refuse(
		place,
		`${label} must be a number`,
		`Give ${label} a number, or remove it from the settings.`,
	);
}

function sharedBody(settings: FieldSettings, place?: ErrorPlace): Shared {
	const { allowNewChoices, maximum, minimum, pattern, required } = settings;
	const validation: FieldValidation = {
		...('minimum' in settings && { min: numberSetting(place, 'Minimum', minimum) }),
		...('maximum' in settings && { max: numberSetting(place, 'Maximum', maximum) }),
		...(pattern && { pattern }),
	};
	return {
		...(required !== undefined && { required }),
		...(allowNewChoices !== undefined && { allow_new_choices: allowNewChoices }),
		...(Object.keys(validation).length > 0 && { validation }),
	};
}

const newChoice = ({ label = '', color }: ChoiceSetting): ChoiceInput => ({
	label,
	...(color && { color: color as Color }),
});

/** Settings of a new field, without its name and type. */
export function newFieldBody(
	settings: FieldSettings,
	place?: ErrorPlace,
): Omit<FieldCreate, 'name' | 'type'> {
	const { description } = settings;
	const choices = (settings.choices?.values ?? []).map(newChoice);
	return {
		...(description && { description }),
		...sharedBody(settings, place),
		...(choices.length > 0 && { choices }),
	};
}

/** Where a field of the type relation leads. Only what was added to the step is sent. */
export function newLinkBody(
	tableId: string,
	settings: FieldSettings,
	place?: ErrorPlace,
): FieldLinkCreate {
	const { inverseMultiple, inverseName, linkBranchId, multiple } = settings;
	let branchId: string | undefined;
	if ('linkBranchId' in settings) {
		branchId = String(linkBranchId ?? '').trim();
		if (branchId === '') {
			refuse(
				place,
				'Linked Table Branch is empty',
				'Without it the default branch of the linked table would be used. Choose a branch, or remove the option.',
			);
		}
	}
	return {
		table_id: tableId,
		...(branchId && { branch_id: branchId }),
		...(inverseName && { inverse_name: inverseName }),
		...(multiple !== undefined && { multiple }),
		...(inverseMultiple !== undefined && { inverse_multiple: inverseMultiple }),
	};
}

function changedChoice({ id, label, color }: ChoiceSetting, index: number, place?: ErrorPlace) {
	const cleanId = id?.trim() ?? '';
	const cleanLabel = label?.trim() ?? '';
	if (!cleanId && !cleanLabel) {
		refuse(
			place,
			`Choice ${index + 1} needs a Choice ID or a Label`,
			'Give a Choice ID to change an existing choice, a Label to add a new one, or remove the entry.',
		);
	}
	return {
		...(cleanId && { id: cleanId }),
		...(cleanLabel && { label }),
		...(color && { color: color === 'none' ? null : (color as Color) }),
	};
}

/** Only what was added to the step. An empty description removes the old one. */
export function changedFieldBody(settings: FieldSettings, place?: ErrorPlace): FieldUpdate {
	const { name, description, removeRules } = settings;
	const shared = sharedBody(settings, place);
	if (removeRules && shared.validation) {
		refuse(
			place,
			'Remove Rules cannot be used with Minimum, Maximum or Pattern',
			'Remove those rules, or turn off Remove Rules.',
		);
	}
	const choices = (settings.choices?.values ?? []).map((entry, index) =>
		changedChoice(entry, index, place),
	);
	return {
		...(name !== undefined && { name }),
		...(description !== undefined && { description: description || null }),
		...shared,
		...(removeRules && { validation: null }),
		...(choices.length > 0 && { choices }),
	};
}
