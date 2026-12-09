import type { ApiCallState } from '$lib/schema/workflow/api-call-state';
import {
	isPlaceholderBodyValue,
	isUnconnectedApiCall,
	placeholderBodyValue
} from '$lib/schema/frontend/placeholders';
import type { WorkingApiCall, WorkingProcess } from '$lib/schema/frontend/working-process';

/*
	The Flex connections of a journey. Every API call step has to be connected to a Flex endpoint before the journey can
	be published, and connecting one fills in the call's method, service, url and the fields of its body. A call that still
	holds the placeholder details from when it was drawn is not connected yet.
*/

/**
 * An endpoint a call can be connected to, with the details it writes into the call and the words that say what it
 * does. A deprecated endpoint still works but is being replaced, so it is shown greyed out.
 */
export interface FlexEndpoint {
	method: ApiCallState['method'];
	service: string;
	url: string;
	description: string;
	// The names of the fields the endpoint expects in its body, as an OpenAPI request body lists them. An endpoint
	// that takes no body, such as one that only reads, leaves this out.
	bodyFields?: string[];
	deprecated?: boolean;
}

/**
 * Tells whether an API call is connected to Flex: it has a real service in place of the placeholder, and every field
 * of its body has a value in place of the placeholder an endpoint leaves. The developer view and the owner review
 * both use this, so they always agree on which calls are connected.
 */
export function isConnectedToFlex(call: WorkingApiCall): boolean {
	return (
		!isUnconnectedApiCall(call) && !Object.values(call.body ?? {}).some(isPlaceholderBodyValue)
	);
}

/**
 * Counts the API call steps of every process and how many of them are connected, for the owner review's summary.
 */
export function flexConnections(processes: Record<string, WorkingProcess>): {
	connected: number;
	total: number;
} {
	const calls = Object.values(processes)
		.flatMap((process) => Object.values(process.states))
		.filter((state): state is WorkingApiCall => state.state_type === 'api_call');
	return { connected: calls.filter(isConnectedToFlex).length, total: calls.length };
}

/**
 * Tells whether a call already holds an endpoint's details, so the endpoint it is connected to can be shown as
 * chosen when the page opens.
 */
export function usesEndpoint(
	call: Pick<ApiCallState, 'method' | 'service' | 'url'>,
	endpoint: FlexEndpoint
): boolean {
	return (
		call.method === endpoint.method &&
		call.service === endpoint.service &&
		call.url === endpoint.url
	);
}

/**
 * Builds the body a call sends once it is connected to an endpoint. The endpoint says which fields it expects, but not
 * which answers go into them, so a field the call already fills keeps its value and a new field is given the
 * placeholder to be filled in from the developer view. A field the endpoint does not expect is left out, and an
 * endpoint that takes no body gives none.
 */
function bodyForEndpoint(body: ApiCallState['body'], endpoint: FlexEndpoint): ApiCallState['body'] {
	if (!endpoint.bodyFields) return undefined;
	return Object.fromEntries(
		endpoint.bodyFields.map((field) => [field, body?.[field] ?? placeholderBodyValue])
	);
}

/**
 * Connects an API call step to an endpoint by writing in the endpoint's method, service, url and body. Everything else
 * on the step, such as where it saves the reply, is kept, because those belong to the journey and are checked in the
 * step's values.
 */
export function callWithEndpoint(call: WorkingApiCall, endpoint: FlexEndpoint): WorkingApiCall {
	// The old body is taken out so a call to an endpoint that takes no body is saved without one.
	const { body, ...rest } = call;
	const { method, service, url } = endpoint;
	const newBody = bodyForEndpoint(body, endpoint);
	return { ...rest, method, service, url, ...(newBody && { body: newBody }) };
}
