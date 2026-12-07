import type { WorkingProcess, WorkingState } from '$lib/schema/frontend/working-process';
import { isModuleKey } from '$lib/modules/add-module';
import { moduleTileFor } from '$lib/modules/module-catalogue';
import { isInModule } from '$lib/modules/module-group';
import { moduleDefinitions, type ModuleKey } from '$lib/modules/module-states';

/*
	Checks the copies of modules in a process against the modules themselves. A copy is every state that shares one
	group id. A copy made by dropping a module always matches, so this is for copies written by someone else, such as
	a form drafted by the model, which can mark states as a module and give them the wrong shape.

	1. A state's shape is its kind, with the kind of answer for a question, so a Yes / No module is a boolean input and
	   a choice. The routes are not compared, because the person joins them.
	2. Every state of a copy must name the same module, and a state that names a module must have a group id, so the
	   canvas can draw its border and it moves and is removed as one.
*/

export type ModuleCopyProblem = { path: string; message: string };

// The shape of a state as a module is compared by: its kind, and the kind of answer for a question.
function shapeOf(state: WorkingState): string {
	return state.state_type === 'input'
		? `input with a ${state.schema.kind} answer`
		: state.state_type;
}

/**
 * Lists the shapes of the states a module adds, in the order they run, such as an input with a boolean answer and
 * then a choice for the Yes / No module.
 */
export function shapesOfModule(key: ModuleKey): string[] {
	return Object.values(moduleDefinitions[key].build((part) => part).states).map(shapeOf);
}

/**
 * Gathers the codes of the states in each copy of a module, by the group id they share. A state with no group id is
 * in no copy.
 */
function copiesOfModules(process: WorkingProcess): Map<string, string[]> {
	const copies = new Map<string, string[]>();
	for (const [code, state] of Object.entries(process.states)) {
		const groupId = state.metadata?.group_id;
		if (typeof groupId === 'string') copies.set(groupId, [...(copies.get(groupId) ?? []), code]);
	}
	return copies;
}

/**
 * Says what is wrong with one copy of a module, or gives nothing back when it matches the module.
 */
function problemWithCopy(
	groupId: string,
	states: WorkingState[],
	isAllowed: (key: ModuleKey) => boolean
): string | undefined {
	const keys = new Set(states.map((state) => state.metadata?.group));
	if (keys.size > 1) return `The states with group_id "${groupId}" name different modules`;

	const [key] = keys;
	if (typeof key !== 'string' || !isModuleKey(key) || !isAllowed(key))
		return `"${String(key)}" is not a module that can be used here`;

	const expected = shapesOfModule(key);
	const found = states.map(shapeOf);
	if (found.toSorted().join() === expected.toSorted().join()) return undefined;
	const label = moduleTileFor(key)?.label ?? key;
	return `The ${label} module with group_id "${groupId}" must be made of: ${expected.join(', ')}. It is made of: ${found.join(', ')}`;
}

/**
 * Finds every copy of a module in a process that is not one the given test allows, or whose states do not have the
 * shapes of the module. An empty list means every copy matches.
 */
export function moduleCopyProblems(
	process: WorkingProcess,
	isAllowed: (key: ModuleKey) => boolean
): ModuleCopyProblem[] {
	const withoutGroupId = Object.entries(process.states)
		.filter(([, state]) => state.metadata?.group !== undefined && !isInModule(state))
		.map(([code]) => ({
			path: `states.${code}.metadata.group_id`,
			message: 'A state that names a module must also have a group_id'
		}));

	const inCopies = [...copiesOfModules(process)].flatMap(([groupId, codes]) => {
		const states = codes.map((code) => process.states[code]);
		const message = problemWithCopy(groupId, states, isAllowed);
		return message ? [{ path: `states.${codes[0]}.metadata.group`, message }] : [];
	});

	return [...withoutGroupId, ...inCopies];
}
