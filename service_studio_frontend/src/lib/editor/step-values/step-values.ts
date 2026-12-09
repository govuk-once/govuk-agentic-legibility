import type { WorkingState } from '$lib/schema/frontend/working-process';

/*
	What the developer view shows and reads for each developer step: a one line summary of its values for the list,
	and the shape of the problems its panel can find when the changes are applied.
*/

/**
 * Writes the main values of a developer step on one line, so the list shows what each step does without opening
 * it. The values are written as they are in the schema.
 */
export function stepValuesSummary(state: WorkingState): string {
	switch (state.state_type) {
		case 'api_call':
			return [
				state.method,
				state.service,
				...(state.assign ? [`assign ${state.assign}`] : [])
			].join(' · ');
		case 'assign': {
			const variables = Object.keys(state.set);
			return variables.length === 1 ? `sets ${variables[0]}` : `sets ${variables.length} values`;
		}
		case 'wait':
			return typeof state.duration === 'string' ? state.duration : state.duration.$;
		case 'invoke':
			return [state.process, ...(state.assign ? [`assign ${state.assign}`] : [])].join(' · ');
		default:
			return '';
	}
}

/**
 * Something that must be put right before a step's changes can be applied. The field is the id of the input it is
 * about, so the error summary can link to it.
 */
export interface StepValueProblem {
	field: string;
	message: string;
}

// What reading a panel's fields gives: the step with its new values, or the problems that stop it being saved.
export type StepValuesResult<State> =
	{ ok: true; state: State } | { ok: false; problems: StepValueProblem[] };
