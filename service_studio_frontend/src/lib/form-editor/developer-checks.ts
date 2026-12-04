import { isPlaceholderBodyValue, isUnconnectedApiCall, placeholderBodyValue } from '$lib/schema/frontend/placeholders';
import { isSavedName, savedNames } from '$lib/schema/frontend/saved-names';
import type { WorkingApiCall, WorkingProcess, WorkingState } from '$lib/schema/frontend/working-process';
import type { JourneyProblem } from '$lib/schema/workflow/validate';
import { bodyNamesNotSaved } from '$lib/form-editor/step-values/api-call-values';

/*
	The checks on the developer steps of a form, the API calls and waits. They sit apart from the checks on how the
	journey connects, because they are about values a developer sets in the developer view. A step whose values are
	already complete has no problem, so a form that was connected before opens without any.

	1. An API call that still has the placeholder service, or a body field still waiting for a value, is not connected
	   to Flex yet. This is a warning, like the other placeholders a form is generated with.
	2. An API call whose body sends a name no step saves is an error, because the journey is broken and the call would
	   send nothing for that field.
	3. A wait set from a saved value must read a name some step saves, or it would find nothing to wait for. This is
	   an error for the same reason.
*/

export type DeveloperProblemKind = 'not_connected' | 'body_name_not_saved' | 'wait_name_not_saved';

/**
 * Finds the warning for an API call that is not connected to Flex yet, or nothing when it is. The fix names what is
 * left to do, because a call can have an endpoint and still have body fields waiting for a value.
 */
function notConnectedWarning(code: string, call: WorkingApiCall): JourneyProblem | undefined {
	const unconnected = isUnconnectedApiCall(call);
	if (!unconnected && !Object.values(call.body ?? {}).some(isPlaceholderBodyValue)) return undefined;
	return {
		path: unconnected ? `states.${code}.service` : `states.${code}.body`,
		state: code,
		kind: 'not_connected',
		message: 'is not connected to Flex',
		title: 'Not connected to Flex',
		fix: unconnected ? 'Select a Flex endpoint in the developer view.' : 'Give every field of its body a value in the developer view.',
		howToFix: 'Connect it to Flex'
	};
}

/**
 * Finds the error for an API call whose body sends names no step saves, or nothing when every name is saved. The
 * placeholder a connected endpoint leaves in a field is never saved either, but it is a warning and not an error, so
 * it is left to notConnectedWarning.
 */
function bodyNameError(code: string, call: WorkingApiCall, saved: Set<string>): JourneyProblem | undefined {
	const names = bodyNamesNotSaved(call.body, saved)
		.map((each) => each.name)
		.filter((name) => name !== placeholderBodyValue.$);
	if (names.length === 0) return undefined;
	return {
		path: `states.${code}.body`,
		state: code,
		kind: 'body_name_not_saved',
		message: `sends ${names.join(', ')}, which no step saves`,
		title: 'Sends a value no step saves',
		fix: `No step saves ${names.join(', ')}. Change the body in the developer view so it only sends names a step saves.`,
		howToFix: 'Change the body in the developer view'
	};
}

/**
 * Finds the error for a wait set from a saved value that no step saves, or nothing when the wait is a set duration
 * or reads a saved name.
 */
function waitNameError(code: string, state: WorkingState, saved: Set<string>): JourneyProblem | undefined {
	if (state.state_type !== 'wait' || typeof state.duration === 'string' || isSavedName(saved, state.duration.$)) return undefined;
	const name = state.duration.$;
	return {
		path: `states.${code}.duration`,
		state: code,
		kind: 'wait_name_not_saved',
		message: `waits for ${name}, which no step saves`,
		title: 'Waits for a value no step saves',
		fix: `No step saves ${name}. Change the wait to a duration such as PT30M, or to the name of a value a step saves.`,
		howToFix: 'Change the wait in the developer view'
	};
}

/**
 * Lists the errors with the developer steps of a form, in the order the steps are stored. The names the journey saves
 * are worked out once for the whole form.
 */
export function developerErrors(process: WorkingProcess): JourneyProblem[] {
	const saved = savedNames(process);
	return Object.entries(process.states).flatMap(([code, state]) => {
		const problem = state.state_type === 'api_call' ? bodyNameError(code, state, saved) : waitNameError(code, state, saved);
		return problem ? [problem] : [];
	});
}

/**
 * Lists the warnings with the developer steps of a form, which are the API calls not connected to Flex yet, in the
 * order the steps are stored.
 */
export function developerWarnings(process: WorkingProcess): JourneyProblem[] {
	return Object.entries(process.states).flatMap(([code, state]) => {
		const problem = state.state_type === 'api_call' ? notConnectedWarning(code, state) : undefined;
		return problem ? [problem] : [];
	});
}
