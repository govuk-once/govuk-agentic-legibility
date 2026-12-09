import type { Span } from '@opentelemetry/api';
import { ATTR_URL_FULL, ATTR_URL_QUERY } from '@opentelemetry/semantic-conventions';

/*
	The fetch instrumentation records the whole address of every outgoing request, query string included, and only
	hides a few signing keys. The links a person gives are fetched on the server, and a query string on one could
	carry something private, so every query string is replaced before the span is sent.
*/

export const REDACTED = 'REDACTED';

/**
 * Gives the address with its query string and fragment replaced, or the address unchanged when it has neither.
 * Anything that is not a whole address is replaced entirely, because it cannot be checked.
 */
export function redactQuery(address: string): string {
	try {
		const url = new URL(address);
		if (url.search === '' && url.hash === '') return address;
		return `${url.origin}${url.pathname}${url.search ? `?${REDACTED}` : ''}`;
	} catch {
		return REDACTED;
	}
}

/**
 * The request hook given to the fetch instrumentation. It runs after the span has its attributes, so it overwrites
 * the address and the query string that were recorded.
 */
export function redactOutgoingRequest(span: Span, request: { origin: string; path: string }): void {
	const address = `${request.origin}${request.path}`;
	span.setAttribute(ATTR_URL_FULL, redactQuery(address));
	if (request.path.includes('?')) span.setAttribute(ATTR_URL_QUERY, REDACTED);
}
