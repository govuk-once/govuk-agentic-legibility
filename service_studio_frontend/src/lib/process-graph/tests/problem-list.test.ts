import { describe, expect, it } from 'vitest';
import { listProblems, problemMarks, problemPlace } from '$lib/process-graph/problem-list';
import type { StateRow } from '$lib/process-graph/state-rows';
import { wordsFor } from '$lib/schema/frontend/journey-problems';
import type { WorkingProcess } from '$lib/schema/frontend/working-process';

const noStart = { path: 'start', ...wordsFor('no_start') };
const noNext = { path: 'states.ask.next', state: 'ask', ...wordsFor('no_next') };

describe('listProblems', () => {
	it('puts the errors of every process before any warning', () => {
		const listed = listProblems([
			{ processId: 'main', errors: [], warnings: [noNext] },
			{ processId: 'about_you', errors: [noStart], warnings: [] }
		]);

		expect(listed).toEqual([
			{ problem: noStart, severity: 'error', processId: 'about_you' },
			{ problem: noNext, severity: 'warning', processId: 'main' }
		]);
	});
});

describe('problemPlace', () => {
	const process = {
		states: { ask: { name: 'Your name' }, decide: { name: 'Over 18' } }
	} as unknown as WorkingProcess;
	const rows: StateRow[] = [
		{ stateId: 'ask', title: 'Your name', number: 8, stateType: 'input' },
		{ stateId: 'decide', title: 'Over 18', stateType: 'choice' }
	];

	it('names a numbered step by its number', () => {
		expect(problemPlace(process, rows, 'ask').label).toBe('Step 8');
	});

	it('names a state with no number by its title', () => {
		expect(problemPlace(process, rows, 'decide').label).toBe('Over 18');
	});
});

describe('problemMarks', () => {
	it('marks only the problems that are about a state', () => {
		const problems = listProblems([{ processId: 'main', errors: [noStart, noNext], warnings: [] }]);
		const marks = problemMarks(problems, (code) => ({ label: code, linkText: code }));

		expect(marks.map((mark) => mark.stateId)).toEqual(['ask']);
	});
});
