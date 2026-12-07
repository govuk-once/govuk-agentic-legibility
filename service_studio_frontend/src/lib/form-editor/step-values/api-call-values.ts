import { apiCallStateSchema } from '$lib/schema/workflow/api-call-state';
import { isPlaceholderBodyValue } from '$lib/schema/frontend/placeholders';
import { dynamicRefSchema, variablePathSchema } from '$lib/schema/workflow/primitives';
import { isSavedName } from '$lib/schema/frontend/saved-names';
import type { WorkingApiCall } from '$lib/schema/frontend/working-process';
import type { StepValueProblem, StepValuesResult } from '$lib/form-editor/step-values/step-values';

/*
	The values of an API call step that are checked in the developer view: where it sends the request, what it
	sends, and where it saves the reply. The body is typed as JSON, as it is written in the schema.
*/

// The methods a call can use, read from the schema so the buttons always match it.
export const apiCallMethods = apiCallStateSchema.shape.method.options;

/**
 * The values of an API call as they are typed in its panel. The body is the JSON text of the body, and empty when the
 * call sends none. Assign is empty when the reply is not saved under a name.
 */
export interface ApiCallValues {
	url: string;
	method: string;
	service: string;
	assign: string;
	body: string;
}

// The id of each field, which a problem names so the error summary can link to it.
export const apiCallFields: Record<keyof ApiCallValues, string> = {
	url: 'api-call-url',
	method: 'api-call-method',
	service: 'api-call-service',
	assign: 'api-call-assign',
	body: 'api-call-body'
};

/**
 * Reads the values of an API call into the text its panel shows. The body is set out over several lines so each
 * field sits on its own line.
 */
export function apiCallValuesOf(state: WorkingApiCall): ApiCallValues {
	return {
		url: state.url,
		method: state.method,
		service: state.service,
		assign: state.assign ?? '',
		body: state.body ? JSON.stringify(state.body, null, 2) : ''
	};
}

/**
 * Finds the first field of a body that sends a saved answer, written as JSON, so a hint or a problem can show the way
 * a saved answer is written using a real field of the call rather than a made up one. A placeholder left to fill in is
 * not a saved answer, so it is passed over. A body with no saved answers gives nothing.
 */
export function savedAnswerExample(
	body: WorkingApiCall['body']
): { field: string; value: string } | undefined {
	const found = Object.entries(body ?? {}).find(
		([, value]) =>
			typeof value === 'object' && value !== null && '$' in value && !isPlaceholderBodyValue(value)
	);
	return (
		found && { field: JSON.stringify({ [found[0]]: found[1] }), value: JSON.stringify(found[1]) }
	);
}

/**
 * Builds an example of how a later step reads the saved reply, using the call's own values, such as
 * submission_check.body.status for a call that saves its reply as submission_check and captures body.status. A call
 * that captures nothing shows the body of the reply, and a call that saves no reply uses the name submission.
 */
export function replyPathExample(state: WorkingApiCall): string {
	const [firstCapture] = Object.values(state.capture ?? {});
	const path = typeof firstCapture === 'string' ? firstCapture : (firstCapture?.from ?? 'body');
	return `${state.assign ?? 'submission'}.${path}`;
}

/**
 * Lists the fields of a body that send a saved answer no step in the journey saves, such as answers.vessel_ when the
 * journey only saves answers.vessel_name. A call like that would send nothing for the field, so the panel refuses it
 * and the check before sending refuses it again.
 */
export function bodyNamesNotSaved(
	body: WorkingApiCall['body'],
	saved: Set<string>
): { field: string; name: string }[] {
	return Object.entries(body ?? {}).flatMap(([field, value]) => {
		const ref = dynamicRefSchema.safeParse(value);
		return ref.success && !isSavedName(saved, ref.data.$) ? [{ field, name: ref.data.$ }] : [];
	});
}

/**
 * Reads the typed body. Empty text means the call sends no body. Anything else must be a JSON object whose values the
 * schema accepts. None of them may still be the placeholder a connected endpoint left for a field to fill in, and
 * every saved answer it sends must be saved by a step of the journey.
 */
function readBody(
	text: string,
	before: WorkingApiCall['body'],
	saved: Set<string>
): { body?: WorkingApiCall['body']; problem?: string } {
	if (text.trim() === '') return {};
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		const example = savedAnswerExample(before);
		return {
			problem: example
				? `Write the body as JSON, such as ${example.field}`
				: 'Write the body as JSON'
		};
	}
	const checked = apiCallStateSchema.shape.body.safeParse(parsed);
	if (!checked.success || checked.data === undefined) {
		return {
			problem: 'Write the body as a JSON object whose values are saved answers or fixed values'
		};
	}
	const unfilled = Object.entries(checked.data).find(([, value]) => isPlaceholderBodyValue(value));
	if (unfilled) return { problem: `Give ${unfilled[0]} a value in the body` };
	const [notSaved] = bodyNamesNotSaved(checked.data, saved);
	if (notSaved)
		return {
			problem: `No step saves ${notSaved.name}. Change ${notSaved.field} to the name of a value a step saves`
		};
	return { body: checked.data };
}

/**
 * Reads the typed values into the call. The url and service must be given. Assign is left out when it is empty, and
 * otherwise must be a name the schema accepts. The names the body sends are checked against the names the journey
 * saves. The rest of the call, such as what it captures from the reply, is kept as it was.
 */
export function apiCallWithValues(
	state: WorkingApiCall,
	values: ApiCallValues,
	saved: Set<string>
): StepValuesResult<WorkingApiCall> {
	const problems: StepValueProblem[] = [];
	const url = values.url.trim();
	const service = values.service.trim();
	const assign = values.assign.trim();
	const method = apiCallStateSchema.shape.method.safeParse(values.method);

	if (url === '') problems.push({ field: apiCallFields.url, message: 'Enter the url' });
	if (!method.success) problems.push({ field: apiCallFields.method, message: 'Choose a method' });
	if (service === '') problems.push({ field: apiCallFields.service, message: 'Enter the service' });
	if (assign !== '' && !variablePathSchema.safeParse(assign).success) {
		problems.push({
			field: apiCallFields.assign,
			message: 'Enter where the reply is saved as a name such as submission, or leave it empty'
		});
	}
	const { body, problem } = readBody(values.body, state.body, saved);
	if (problem) problems.push({ field: apiCallFields.body, message: problem });

	if (problems.length > 0 || !method.success) return { ok: false, problems };

	// The old body and save name are taken out, so an emptied field leaves the call without them.
	const { body: _oldBody, assign: _oldAssign, ...rest } = state;
	return {
		ok: true,
		state: {
			...rest,
			url,
			method: method.data,
			service,
			...(assign && { assign }),
			...(body && { body })
		}
	};
}
