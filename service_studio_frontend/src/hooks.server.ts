import type { Handle, HandleServerError } from '@sveltejs/kit';
import { recordRequestDuration } from '$lib/server/telemetry/instruments';
import { logError, recordSpanError } from '$lib/server/telemetry/telemetry';

/**
 * Times every request the server answers. SvelteKit traces the request itself; this adds the duration metric, which
 * is what the error rate and latency alarms in CloudWatch are built on. A request that throws is counted as a 500.
 */
export const handle: Handle = async ({ event, resolve }) => {
	const started = performance.now();
	let status = 500;
	try {
		const response = await resolve(event);
		status = response.status;
		return response;
	} finally {
		recordRequestDuration((performance.now() - started) / 1000, event.request.method, event.route.id, status);
	}
};

/**
 * Called for an error that nothing else caught. It is recorded on the request's span and logged with the route, so it
 * can be found from the trace. The person sees SvelteKit's usual message and not the error itself.
 */
export const handleError: HandleServerError = ({ error, event, status, message }) => {
	// SvelteKit calls this for an address that matches no page too. That is not a fault in the server, and it is
	// already counted by its status in the duration metric, so it is not logged as an error.
	if (status === 404) return { message };

	recordSpanError(event.tracing.current, error);
	logError('Unhandled server error', error, { 'http.route': event.route.id ?? 'unmatched', 'http.response.status_code': status }, event.tracing.current);
	return { message };
};
