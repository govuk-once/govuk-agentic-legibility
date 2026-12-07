import { describeDuration } from '$lib/process-graph/describe-value';
import { durationSchema, variablePathSchema } from '$lib/schema/workflow/primitives';
import { isSavedName } from '$lib/schema/frontend/saved-names';
import type { WorkingWait } from '$lib/schema/frontend/working-process';
import type { StepValuesResult } from '$lib/form-editor/step-values/step-values';

/*
	The one value of a wait step: how long it waits. It is written as a duration such as PT30M, or as the name of a
	saved value that holds the duration, such as wait_time.
*/

// The id of the duration field, which a problem names so the error summary can link to it.
export const waitDurationField = 'wait-duration';

/**
 * Writes the duration of a wait as it is typed: the duration itself, or the name of the saved value that holds it.
 */
export function waitDurationText(state: WorkingWait): string {
	return typeof state.duration === 'string' ? state.duration : state.duration.$;
}

// Durations offered as examples beside the field, which fill it in when chosen.
export const waitDurationExamples = ['PT3M', 'PT1H', 'PT1D'];

/**
 * Reads the typed duration into the wait. Text that is a duration is written as one, and text that is the name of a
 * saved value is written as a reference to it. A name must be one the journey saves, because the wait would find
 * nothing under a name no step saves, such as one that is spelt wrong.
 */
export function waitWithDuration(
	state: WorkingWait,
	text: string,
	saved: Set<string>
): StepValuesResult<WorkingWait> {
	const typed = text.trim();
	const problem = (message: string): StepValuesResult<WorkingWait> => ({
		ok: false,
		problems: [{ field: waitDurationField, message }]
	});

	if (durationSchema.safeParse(typed).success)
		return { ok: true, state: { ...state, duration: typed } };
	if (!variablePathSchema.safeParse(typed).success) {
		return problem(
			'Enter a duration such as PT30M, or the name of a saved value such as wait_time'
		);
	}
	if (!isSavedName(saved, typed)) {
		return problem(
			`No step saves ${typed}. Enter a duration such as PT30M, or the name of a value a step saves`
		);
	}
	return { ok: true, state: { ...state, duration: { $: typed } } };
}

/**
 * Writes a typed duration in words, such as "30 minutes" for PT30M, so the panel can say how long the wait is. Text
 * that is not a duration, such as the name of a saved value, gives nothing.
 */
export function typedDurationInWords(text: string): string | undefined {
	const typed = text.trim();
	return durationSchema.safeParse(typed).success ? describeDuration(typed) : undefined;
}
