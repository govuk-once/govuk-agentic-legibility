import { describe, expect, it } from 'vitest';
import { isModuleKey } from '$lib/modules/add-module';
import { moduleDefinitions } from '$lib/modules/module-states';
import { withRoutesForNewOptions } from '$lib/modules/option-routes';
import type { WorkingProcess, WorkingState } from '$lib/schema/frontend/working-process';

// The module is found by its setting, so the tests do not depend on which module has it.
const addsRoutes = Object.keys(moduleDefinitions).find(
	(key) => isModuleKey(key) && moduleDefinitions[key].addsRoutesForOptions
);

function input(values: string[], group = addsRoutes) {
	return {
		state_type: 'input',
		assign: 'colour',
		schema: { kind: 'select_one', options: values.map((value) => ({ value, label: value })) },
		metadata: { group, group_id: 'copy_1' }
	} as unknown as WorkingState;
}

function processWith(ask: WorkingState, decisionGroupId = 'copy_1') {
	return {
		states: {
			ask,
			decide: { state_type: 'choice', rules: [], metadata: { group_id: decisionGroupId } }
		}
	} as unknown as WorkingProcess;
}

describe('withRoutesForNewOptions', () => {
	it('adds a loose way out for each new option', () => {
		const process = processWith(input(['option_1']));

		const { decide } = withRoutesForNewOptions(
			process,
			'ask',
			input(['option_1', 'option_2'])
		).states;

		expect(decide).toMatchObject({
			rules: [{ when: { op: 'eq', path: 'colour', value: 'option_2' } }]
		});
	});

	it('leaves the process as it was when no option is new', () => {
		const process = processWith(input(['option_1', 'option_2']));

		expect(withRoutesForNewOptions(process, 'ask', input(['option_1']))).toBe(process);
	});

	it('leaves the process as it was when the module does not add routes', () => {
		const process = processWith(input(['option_1'], 'not_a_module'));

		expect(withRoutesForNewOptions(process, 'ask', input(['option_1', 'option_2']))).toBe(process);
	});

	it('leaves the decision of another copy of the module alone', () => {
		const process = processWith(input(['option_1']), 'copy_2');

		expect(withRoutesForNewOptions(process, 'ask', input(['option_1', 'option_2']))).toBe(process);
	});
});
