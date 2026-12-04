import type { WorkingProcess } from '$lib/schema/frontend/working-process';

/*
	The names a journey saves values under, so a step that reads a name can be checked against them. A name is saved by
	the starting values of the process, by where an input, an API call or a run of another process saves its result, by
	the names an API call captures from its reply, and by the names an assign sets.
*/

/**
 * Lists every name the journey saves a value under.
 */
export function savedNames(process: WorkingProcess): Set<string> {
	const names = new Set(Object.keys(process.vars));
	for (const state of Object.values(process.states)) {
		switch (state.state_type) {
			case 'input':
			case 'invoke':
				if (state.assign) names.add(state.assign);
				break;
			case 'api_call':
				if (state.assign) names.add(state.assign);
				Object.keys(state.capture ?? {}).forEach((name) => names.add(name));
				break;
			case 'assign':
				Object.keys(state.set).forEach((name) => names.add(name));
				break;
		}
	}
	return names;
}

/**
 * Tells whether a name is saved by the journey. Saving a name saves everything inside it, so answers.email counts as
 * saved when answers is.
 */
export function isSavedName(names: Set<string>, name: string): boolean {
	return [...names].some((saved) => name === saved || name.startsWith(`${saved}.`));
}
