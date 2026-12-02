// In OpenTelemetry JS 3.x the logs API is part of @opentelemetry/api, which is where the SDK registers its logger
// provider. The older @opentelemetry/api-logs package keeps a separate global and must not be used.
import { context, logs, SeverityNumber, SpanStatusCode, trace, type Attributes, type Span } from '@opentelemetry/api';
import { DEFAULT_SERVICE_NAME } from '$lib/server/telemetry/config';

/*
	What the rest of the server uses to record spans and logs. The metrics are in instruments.ts. Everything here goes
	through the OpenTelemetry API, which does nothing until the SDK is started in src/instrumentation.server.ts, so
	these can be called from anywhere, including tests, without anything being sent.

	Never record what a person typed, the prompt or the model's reply. See docs/open-telemetry-plan.md.
*/

const SCOPE = DEFAULT_SERVICE_NAME;

export const tracer = trace.getTracer(SCOPE);
const logger = logs.getLogger(SCOPE);

/**
 * Runs some work inside a new span that is the child of the current one. If the work throws, the error is recorded
 * on the span, the span is marked as failed, and the error is thrown on. The span always ends.
 */
export async function withSpan<T>(name: string, attributes: Attributes, work: (span: Span) => Promise<T>): Promise<T> {
	return tracer.startActiveSpan(name, { attributes }, async (span) => {
		try {
			return await work(span);
		} catch (error) {
			recordSpanError(span, error);
			throw error;
		} finally {
			span.end();
		}
	});
}

/**
 * The kind of an error, for the error.type attribute that dashboards group failures by. It is the error's name, or
 * its class when the name is only "Error", which is so for the errors the Anthropic SDK throws, such as
 * RateLimitError.
 */
export function errorType(error: unknown): string {
	if (!(error instanceof Error)) return typeof error;
	return error.name !== 'Error' ? error.name : error.constructor.name;
}

/**
 * Marks a span as failed because of an error. The error's kind goes in error.type, and the error itself is recorded
 * as an exception event with its message and stack.
 */
export function recordSpanError(span: Span, error: unknown): void {
	const exception = error instanceof Error ? error : new Error(String(error));
	span.recordException(exception);
	span.setAttribute('error.type', errorType(error));
	span.setStatus({ code: SpanStatusCode.ERROR, message: exception.message });
}

/**
 * Marks a span as failed for a reason that is not an error that was thrown, such as a reply that never passed the
 * check. The reason should be one of a few known values, because dashboards group by it.
 */
export function markSpanFailed(span: Span, reason: string): void {
	span.setAttribute('error.type', reason);
	span.setStatus({ code: SpanStatusCode.ERROR, message: reason });
}

/**
 * Writes an error log record. It is linked to the given span, or to the current one, so CloudWatch can go from the
 * log line to the trace. It is also written to the console, so it is still seen when telemetry is off.
 */
export function logError(message: string, error: unknown, attributes: Attributes = {}, span?: Span): void {
	const exception = error instanceof Error ? error : undefined;
	logger.emit({
		severityNumber: SeverityNumber.ERROR,
		severityText: 'ERROR',
		body: message,
		attributes: {
			...attributes,
			'exception.type': errorType(error),
			'exception.message': exception?.message ?? String(error),
			...(exception?.stack ? { 'exception.stacktrace': exception.stack } : {})
		},
		context: span ? trace.setSpan(context.active(), span) : context.active()
	});
	console.error(message, error);
}
