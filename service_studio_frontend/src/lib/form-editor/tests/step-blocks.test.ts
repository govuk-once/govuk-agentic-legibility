import { describe, expect, it } from 'vitest';
import { statesRemovedWith } from '$lib/form-editor/step-blocks';
import type { WorkingProcess } from '$lib/schema/frontend/working-process';

// The save_name assign sits before the age input. The question and the decision came in with one module.
const process = {
	start: 'name',
	states: {
		name: { state_type: 'input', next: 'save_name' },
		save_name: { state_type: 'assign', next: 'age' },
		age: { state_type: 'input', next: 'question' },
		question: { state_type: 'input', next: 'decision', metadata: { group_id: 'module_1' } },
		decision: {
			state_type: 'choice',
			rules: [],
			default: 'save_end',
			metadata: { group_id: 'module_1' }
		},
		save_end: { state_type: 'assign', next: 'end' },
		end: { state_type: 'end' }
	}
} as unknown as WorkingProcess;

describe('statesRemovedWith', () => {
	it('takes the assign that saves an answer out with the step after it', () => {
		expect(statesRemovedWith(process, ['age'])).toEqual(['save_name', 'age']);
	});

	it('leaves the step in when only its assign is removed', () => {
		expect(statesRemovedWith(process, ['save_name'])).toEqual(['save_name']);
	});

	it('leaves the assign before an end in', () => {
		expect(statesRemovedWith(process, ['end'])).toEqual(['end']);
	});

	it('takes every state of a module out, each listed once', () => {
		expect(statesRemovedWith(process, ['question', 'decision'])).toEqual(['question', 'decision']);
	});
});
