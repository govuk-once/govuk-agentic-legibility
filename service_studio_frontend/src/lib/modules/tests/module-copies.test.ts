import { describe, expect, it } from 'vitest';
import { moduleCopyProblems } from '$lib/modules/module-copies';
import { moduleDefinitions, type ModuleKey } from '$lib/modules/module-states';
import type { WorkingProcess, WorkingState } from '$lib/schema/frontend/working-process';

const key: ModuleKey = 'boolean_decision';
const allowAll: (key: ModuleKey) => boolean = () => true;

// A copy of the module as it is added to the canvas, with its group on every state.
function copyOfModule(group: string = key): Record<string, WorkingState> {
	const { states } = moduleDefinitions[key].build((part) => part);
	return Object.fromEntries(
		Object.entries(states).map(([code, state]) => [
			code,
			{ ...state, metadata: { ...state.metadata, group, group_id: 'copy_1' } }
		])
	);
}

function problemsWith(states: Record<string, unknown>, isAllowed = allowAll) {
	return moduleCopyProblems({ states } as unknown as WorkingProcess, isAllowed);
}

describe('moduleCopyProblems', () => {
	it('finds nothing wrong with a copy that matches its module', () => {
		expect(problemsWith(copyOfModule())).toEqual([]);
	});

	it('leaves alone a state that is not in a module', () => {
		expect(problemsWith({ ask: { state_type: 'input' } })).toEqual([]);
	});

	it('finds a state that names a module and has no group id', () => {
		const problems = problemsWith({ ask: { state_type: 'input', metadata: { group: key } } });

		expect(problems.map((problem) => problem.path)).toEqual(['states.ask.metadata.group_id']);
	});

	it.each<[string, Record<string, unknown>, (key: ModuleKey) => boolean]>([
		[
			'names different modules',
			{ ...copyOfModule(), extra: { state_type: 'end', metadata: { group_id: 'copy_1' } } },
			allowAll
		],
		['names no real module', copyOfModule('not_a_module'), allowAll],
		['names a module that is not allowed', copyOfModule(), () => false],
		['has a state missing', Object.fromEntries(Object.entries(copyOfModule()).slice(1)), allowAll]
	])('finds one problem with a copy that %s', (_, states, isAllowed) => {
		const problems = problemsWith(states, isAllowed);

		expect(problems.map((problem) => problem.path)).toEqual([
			`states.${Object.keys(states)[0]}.metadata.group`
		]);
	});
});
