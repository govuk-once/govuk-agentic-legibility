import { isEditableInForm } from '$lib/form-editor/schema/form-states';
import { isInModule, statesOfSameModule } from '$lib/modules/module-group';
import { assignBefore, stepWithItsAssign } from '$lib/schema/frontend/edit-process';
import { hasNext } from '$lib/schema/frontend/edit-state';
import type { WorkingProcess } from '$lib/schema/frontend/working-process';

/**
 * Lists the states that move together with a step when it is moved up or down the list of steps. A state that came
 * in with a module moves with every other state of that copy of the module, so no part of a module is left behind.
 * Any other step moves with the assign that saves an answer before it, when there is one.
 */
export function formStepBlock(process: WorkingProcess, code: string): string[] {
	return isInModule(process.states[code])
		? statesOfSameModule(process, code)
		: stepWithItsAssign(process, code);
}

/**
 * Lists a state to take out together with the assign that goes with it. A form saves an answer with an assign
 * placed straight before the next input or message. The step and that assign are taken out together, in the same
 * way as they move together.
 */
function withAttachedAssign(process: WorkingProcess, code: string): string[] {
	const state = process.states[code];
	const attached =
		state && isEditableInForm(state) && hasNext(state) ? assignBefore(process, code) : undefined;
	return attached ? [attached, code] : [code];
}

/**
 * Lists every state that goes when the given states are removed. A state that came in with a module takes every other
 * state of that copy of the module with it, so no part of a module is left behind.
 */
export function statesRemovedWith(process: WorkingProcess, codes: string[]): string[] {
	const withModules = codes.flatMap((code) => statesOfSameModule(process, code));
	return [...new Set(withModules.flatMap((code) => withAttachedAssign(process, code)))];
}
