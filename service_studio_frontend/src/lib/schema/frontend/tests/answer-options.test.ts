import { describe, expect, it } from 'vitest';
import { newOption } from '$lib/schema/frontend/answer-options';
import { answersTested } from '$lib/schema/frontend/choice-answers';
import type { WorkingProcess } from '$lib/schema/frontend/working-process';

const options = [
	{ value: 'option_1', label: 'Red' },
	{ value: 'option_2', label: 'Blue' }
];

describe('newOption', () => {
	it('regression: never takes the value of a removed option a decision still tests', () => {
		expect(newOption(options, new Set(['option_3'])).value).toBe('option_4');
	});

	it('never takes the value of another option', () => {
		const [, second] = options;
		const withGap = [second, { value: 'option_3', label: 'Green' }];

		expect(newOption(withGap, new Set()).value).toBe('option_4');
	});
});

describe('answersTested', () => {
	it('finds the answers to this input only, inside joined conditions too', () => {
		const process = {
			states: {
				ask: { state_type: 'input', assign: 'colour' },
				decide: {
					state_type: 'choice',
					rules: [
						{ when: { op: 'eq', path: 'colour', value: 'option_1' } },
						{ when: { op: 'eq', path: 'size', value: 'option_2' } },
						{ when: { op: 'or', all: [{ op: 'eq', path: 'colour', value: 'option_3' }] } }
					]
				}
			}
		} as unknown as WorkingProcess;

		expect([...answersTested(process, { assign: 'colour' })]).toEqual(['option_1', 'option_3']);
	});
});
