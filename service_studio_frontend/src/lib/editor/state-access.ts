import type { State } from '$lib/schema/workflow/process';
import type { WorkingState } from '$lib/schema/frontend/working-process';

/*
	What the editor does with each kind of state. A journey is mostly inputs and messages joined by decisions, so those
	are edited on the graph, and so is the end. The other kinds, for example an assign that saves a repeated answer or
	an API call that submits a form, are shown on the graph but not edited there. A developer sets them up in the
	developer view.
*/

export type StateAccess = 'editable' | 'read only';

// The record is keyed by every kind of state, so adding a kind to the schema without saying how the editor treats it
// fails to compile.
const stateAccess: Record<State['state_type'], StateAccess> = {
	input: 'editable',
	output: 'editable',
	choice: 'editable',
	end: 'editable',
	assign: 'read only',
	wait: 'read only',
	invoke: 'read only',
	api_call: 'read only'
};

// The kinds of state that are developer steps, which are set up in the developer view. An assign saves a repeated
// answer, an API call sends the form or checks on it, a wait pauses before checking again, and an invoke runs another
// process of a service.
export const developerStateTypes: readonly State['state_type'][] = [
	'assign',
	'api_call',
	'wait',
	'invoke'
];

/**
 * Tells whether a state can be changed in the developer view. An invoke can only be read there, because its values
 * connect two processes and are not edited yet.
 */
export function isEditableInDeveloperView(state: WorkingState): boolean {
	return developerStateTypes.includes(state.state_type) && state.state_type !== 'invoke';
}

/**
 * Tells whether a person can change a state on the graph, without the developer view.
 */
export function isEditableState(state: WorkingState): boolean {
	return stateAccess[state.state_type] === 'editable';
}
