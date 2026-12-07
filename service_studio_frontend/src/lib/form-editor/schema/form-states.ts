import type { State } from '$lib/schema/workflow/process';
import type { WorkingState } from '$lib/schema/frontend/working-process';

/*
	What the form editor does with each kind of state. A form is mostly inputs and messages joined by decisions,
	so those are edited here, and so is the end. The other kinds may appear in a form, for example an assign that
	saves a repeated answer or an API call that submits the form, and they are shown but not edited. They are set by a
	developer at the technical review.

	Forms use the same schema as services, so nothing here refuses a kind of state.
*/

export type FormStateAccess = 'editable' | 'read only';

// The record is keyed by every kind of state, so adding a kind to the schema without saying how a form treats it
// fails to compile.
const formStateAccess: Record<State['state_type'], FormStateAccess> = {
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
export const formDeveloperStateTypes: readonly State['state_type'][] = [
	'assign',
	'api_call',
	'wait',
	'invoke'
];

/**
 * Tells whether a person can change a state in the form editor. A read only state is shown with its values as text.
 */
export function isEditableInForm(state: WorkingState): boolean {
	return formStateAccess[state.state_type] === 'editable';
}
