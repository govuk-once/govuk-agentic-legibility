import type { WorkingProcess } from '$lib/schema/frontend/working-process';

/*
	The names a journey saves values under, so a step that reads a name can be checked against them. A name is saved by
	the starting values of the process, by where an input, an API call or a run of another process saves its result, by
	the names an API call captures from its reply, and by the names an assign sets. A process that another process runs
	can also read the values passed in to it.
*/

/**
 * Adds the names a starting value saves. A starting value that is an object, such as answers: {}, only makes a place
 * for later steps to save into, so it saves the names of what it already holds and not every name inside it.
 * Otherwise answers.anything would count as saved in a journey that starts with an empty answers.
 */
function addStartingNames(names: Set<string>, name: string, value: unknown) {
	if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
		Object.entries(value).forEach(([key, inner]) =>
			addStartingNames(names, `${name}.${key}`, inner)
		);
	} else {
		names.add(name);
	}
}

/**
 * Lists the names a process is given values under when another process runs it. The process reads them as
 * input.name, so a nino passed in by an invoke state is read as input.nino.
 */
function passedInNames(processId: string, processes: Record<string, WorkingProcess>): string[] {
	return Object.values(processes)
		.flatMap((process) => Object.values(process.states))
		.flatMap((state) =>
			state.state_type === 'invoke' && state.process === processId
				? Object.keys(state.input ?? {}).map((name) => `input.${name}`)
				: []
		);
}

/**
 * Lists every name a process can read a value from. All the processes of the workflow are given, because one of them
 * may pass values into this one.
 */
export function savedNames(
	process: WorkingProcess,
	processes: Record<string, WorkingProcess>
): Set<string> {
	const names = new Set(passedInNames(process.process_id, processes));
	Object.entries(process.vars).forEach(([name, value]) => addStartingNames(names, name, value));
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
 * saved when answers is. Reading a group of names counts too when a step saves something inside it, so answers
 * counts as saved when answers.email is.
 */
export function isSavedName(names: Set<string>, name: string): boolean {
	return [...names].some(
		(saved) => name === saved || name.startsWith(`${saved}.`) || saved.startsWith(`${name}.`)
	);
}
