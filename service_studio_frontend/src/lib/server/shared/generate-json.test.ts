import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import { RateLimitError } from '@anthropic-ai/sdk';
import type Anthropic from '@anthropic-ai/sdk';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateJson, type CheckResult, type ModelClient, type ModelReply } from '$lib/server/shared/generate-json';
import { useTestTelemetry } from '$lib/server/telemetry/testing';

const telemetry = useTestTelemetry();
const MODEL = 'eu.anthropic.claude-sonnet-5';
const PROMPT = 'Service name: PRIVATE-NAME-THAT-MUST-NOT-LEAK';

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
	consoleError.mockRestore();
	await telemetry.reset();
});
afterAll(() => telemetry.shutdown());

// A reply from the model with the given text, and the usage the real client gives.
function reply(text: string): ModelReply {
	return {
		id: 'msg_123',
		stop_reason: 'end_turn',
		usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: null },
		content: [{ type: 'text', text, citations: null } as Anthropic.TextBlock]
	};
}

// A client that gives the replies in turn, or throws when the next one is an error.
function fakeClient(replies: (ModelReply | Error)[]): ModelClient {
	return {
		messages: {
			stream: () => {
				const next = replies.shift();
				return {
					finalMessage: async () => {
						if (!next) throw new Error('The fake client has no more replies');
						if (next instanceof Error) throw next;
						return next;
					}
				};
			}
		}
	};
}

// Passes JSON with a name, so a test can choose a reply that passes or fails.
function check(parsed: unknown): CheckResult<{ name: string }> {
	return typeof parsed === 'object' && parsed !== null && 'name' in parsed
		? { ok: true, value: parsed as { name: string } }
		: { ok: false, issues: [{ path: 'name', message: 'Required' }] };
}

function run(replies: (ModelReply | Error)[]) {
	return generateJson({ client: fakeClient(replies), model: MODEL, maxTokens: 32000, system: 'system', messages: [{ role: 'user', content: PROMPT }], check });
}

const spansNamed = (name: string) => telemetry.spans.getFinishedSpans().filter((span) => span.name === name);

describe('generateJson', () => {
	it('records one chat span with the GenAI attributes when the first reply passes', async () => {
		const result = await run([reply('{"name":"Apply"}')]);

		expect(result).toMatchObject({ ok: true, attempts: 1, outcome: 'success' });
		const chat = telemetry.span(`chat ${MODEL}`);
		expect(chat.kind).toBe(SpanKind.CLIENT);
		expect(chat.attributes).toMatchObject({
			'gen_ai.operation.name': 'chat',
			'gen_ai.provider.name': 'aws.bedrock',
			'gen_ai.request.model': MODEL,
			'gen_ai.request.max_tokens': 32000,
			'gen_ai.response.id': 'msg_123',
			'gen_ai.response.finish_reasons': ['end_turn'],
			'gen_ai.usage.input_tokens': 1200,
			'gen_ai.usage.output_tokens': 300,
			'app.generation.attempt': 1
		});
		expect(telemetry.span('generation.check').attributes).toMatchObject({ 'app.check.outcome': 'passed', 'app.check.issue_count': 0, 'app.check.json_valid': true });
	});

	it('records the tokens used and the duration of the call as metrics', async () => {
		await run([reply('{"name":"Apply"}')]);

		const base = { 'gen_ai.operation.name': 'chat', 'gen_ai.provider.name': 'aws.bedrock', 'gen_ai.request.model': MODEL };
		expect(await telemetry.metric('gen_ai.client.token.usage')).toEqual([
			{ attributes: { ...base, 'gen_ai.token.type': 'input' }, value: 1 },
			{ attributes: { ...base, 'gen_ai.token.type': 'output' }, value: 1 }
		]);
	});

	it('records a span for each try when the first reply fails the check', async () => {
		const result = await run([reply('{"other":1}'), reply('{"name":"Apply"}')]);

		expect(result).toMatchObject({ ok: true, attempts: 2, outcome: 'success' });
		expect(spansNamed(`chat ${MODEL}`).map((span) => span.attributes['app.generation.attempt'])).toEqual([1, 2]);
		expect(spansNamed('generation.check').map((span) => span.attributes['app.check.outcome'])).toEqual(['failed', 'passed']);
	});

	it('says the reply was invalid after the retry when both replies fail', async () => {
		const result = await run([reply('not json'), reply('{"other":1}')]);

		expect(result).toMatchObject({ ok: false, attempts: 2, outcome: 'invalid_after_retry' });
		expect(spansNamed('generation.check').map((span) => span.attributes['app.check.json_valid'])).toEqual([false, true]);
	});

	it('records a failed call with its kind, status and Bedrock request id, and logs it', async () => {
		const failure = new RateLimitError(429, {}, 'Too many requests', new Headers({ 'x-amzn-requestid': 'req-abc' }));

		const result = await run([failure]);

		// The problem the person sees is the same as before telemetry was added.
		expect(result).toEqual({ ok: false, issues: [{ path: '(root)', message: failure.message }], attempts: 1, outcome: 'model_error' });

		const chat = telemetry.span(`chat ${MODEL}`);
		expect(chat.status.code).toBe(SpanStatusCode.ERROR);
		expect(chat.attributes).toMatchObject({ 'error.type': 'RateLimitError', 'http.response.status_code': 429, 'aws.request_id': 'req-abc' });

		const [record] = telemetry.logRecords.getFinishedLogRecords();
		expect(record.attributes).toMatchObject({ 'exception.type': 'RateLimitError', 'aws.request_id': 'req-abc', 'app.generation.attempt': 1 });

		const [duration] = await telemetry.metric('gen_ai.client.operation.duration');
		expect(duration.attributes['error.type']).toBe('RateLimitError');
	});

	it('gives the general message for a failure that is not from the SDK', async () => {
		const result = await run([new TypeError('fetch failed')]);
		expect(result).toMatchObject({ outcome: 'model_error', issues: [{ message: 'Could not reach Claude on Amazon Bedrock.' }] });
	});

	it('never records the prompt or the reply', async () => {
		await run([reply('{"other":"REPLY-THAT-MUST-NOT-LEAK"}'), reply('{"name":"Apply"}')]);

		const recorded = JSON.stringify(telemetry.spans.getFinishedSpans().map((span) => [span.attributes, span.events]));
		expect(recorded).not.toContain('PRIVATE-NAME');
		expect(recorded).not.toContain('REPLY-THAT');
	});
});
