import { SpanStatusCode } from '@opentelemetry/api';
import { RateLimitError } from '@anthropic-ai/sdk';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { normaliseMethod, recordRequestDuration } from '$lib/server/telemetry/instruments';
import { errorType, logError, withSpan } from '$lib/server/telemetry/telemetry';
import { useTestTelemetry } from '$lib/server/telemetry/testing';

const telemetry = useTestTelemetry();

afterEach(() => telemetry.reset());
afterAll(() => telemetry.shutdown());

describe('withSpan', () => {
	it('gives back what the work returns and ends the span with its attributes', async () => {
		const result = await withSpan('draft.generate', { 'app.draft.kind': 'form' }, async () => 'done');

		expect(result).toBe('done');
		const span = telemetry.span('draft.generate');
		expect(span.attributes['app.draft.kind']).toBe('form');
		expect(span.status.code).toBe(SpanStatusCode.UNSET);
	});

	it('records an error on the span, marks it as failed and throws it on', async () => {
		const failure = new TypeError('fetch failed');

		await expect(withSpan('link.fetch', {}, async () => Promise.reject(failure))).rejects.toBe(failure);

		const span = telemetry.span('link.fetch');
		expect(span.status).toEqual({ code: SpanStatusCode.ERROR, message: 'fetch failed' });
		expect(span.attributes['error.type']).toBe('TypeError');
		expect(span.events.map((event) => event.name)).toContain('exception');
	});
});

describe('errorType', () => {
	it('uses the class for an Anthropic SDK error, whose name is only "Error"', () => {
		expect(errorType(new RateLimitError(429, {}, 'slow down', new Headers()))).toBe('RateLimitError');
	});

	it('uses the name when it says more than "Error"', () => {
		expect(errorType(new DOMException('aborted', 'TimeoutError'))).toBe('TimeoutError');
	});

	it('uses the type of something thrown that is not an error', () => {
		expect(errorType('oops')).toBe('string');
	});
});

describe('logError', () => {
	it('writes an error log record linked to the given span, and to the console', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

		await withSpan('draft.generate', {}, async (span) => logError('It went wrong', new TypeError('bad'), { 'app.draft.kind': 'form' }, span));

		const [record] = telemetry.logRecords.getFinishedLogRecords();
		expect(record.body).toBe('It went wrong');
		expect(record.severityText).toBe('ERROR');
		expect(record.attributes).toMatchObject({ 'app.draft.kind': 'form', 'exception.type': 'TypeError', 'exception.message': 'bad' });
		expect(record.spanContext?.spanId).toBe(telemetry.span('draft.generate').spanContext().spanId);
		expect(consoleError).toHaveBeenCalledOnce();
		consoleError.mockRestore();
	});
});

describe('recordRequestDuration', () => {
	it('records the duration against the route id, never the address', async () => {
		recordRequestDuration(0.25, 'POST', '/onboard/form/draft', 200);
		recordRequestDuration(0.5, 'BREW', null, 500);

		expect(await telemetry.metric('http.server.request.duration')).toEqual([
			{ attributes: { 'http.request.method': 'POST', 'http.route': '/onboard/form/draft', 'http.response.status_code': 200 }, value: 1 },
			{ attributes: { 'http.request.method': '_OTHER', 'http.route': 'unmatched', 'http.response.status_code': 500 }, value: 1 }
		]);
	});
});

describe('normaliseMethod', () => {
	it('keeps the methods the semantic conventions name and folds the rest into _OTHER', () => {
		expect(normaliseMethod('PATCH')).toBe('PATCH');
		expect(normaliseMethod('get')).toBe('_OTHER');
	});
});
