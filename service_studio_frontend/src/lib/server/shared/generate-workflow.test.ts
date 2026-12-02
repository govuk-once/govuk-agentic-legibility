import { SpanStatusCode } from '@opentelemetry/api';
import type Anthropic from '@anthropic-ai/sdk';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelClient, ModelReply } from '$lib/server/shared/generate-json';
import { generateWorkflow, type DraftKind } from '$lib/server/shared/generate-workflow';
import { useTestTelemetry } from '$lib/server/telemetry/testing';

const telemetry = useTestTelemetry();

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
	consoleError.mockRestore();
	await telemetry.reset();
});
afterAll(() => telemetry.shutdown());

// A kind of draft whose wrapper is never reached, because these tests only send replies that fail the process check.
const formKind: DraftKind = {
	subject: 'Form',
	system: 'system',
	wrap: () => {
		throw new Error('Not reached');
	}
};

const details = { name: 'Apply for a licence', description: 'A form', links: [''] };

function clientReplying(...replies: (ModelReply | Error)[]): ModelClient {
	return {
		messages: {
			stream: () => {
				const next = replies.shift();
				return {
					finalMessage: async () => {
						if (!next || next instanceof Error) throw next ?? new Error('No more replies');
						return next;
					}
				};
			}
		}
	};
}

const text = (body: string): ModelReply => ({ content: [{ type: 'text', text: body, citations: null } as Anthropic.TextBlock] });

describe('generateWorkflow', () => {
	it('records a failed draft.generate span over the links and both tries when no reply passes', async () => {
		await generateWorkflow(details, formKind, { client: clientReplying(text('{}'), text('{}')), modelId: 'model' });

		const draft = telemetry.span('draft.generate');
		expect(draft.status.code).toBe(SpanStatusCode.ERROR);
		expect(draft.attributes).toMatchObject({
			'app.draft.kind': 'form',
			'app.links.count': 0,
			'app.outcome': 'invalid_after_retry',
			'app.generation.attempts': 2,
			'app.warnings.count': 0,
			'error.type': 'invalid_after_retry'
		});

		// The links and the calls to the model all sit inside the draft's span.
		const children = telemetry.spans.getFinishedSpans().filter((span) => span.parentSpanContext?.spanId === draft.spanContext().spanId);
		expect(children.map((span) => span.name).sort()).toEqual(['chat model', 'chat model', 'generation.check', 'generation.check', 'links.read']);
	});

	it('counts the draft by kind and outcome, and the retry', async () => {
		await generateWorkflow(details, formKind, { client: clientReplying(text('{}'), text('{}')), modelId: 'model' });

		expect(await telemetry.metric('app.draft.generations')).toEqual([{ attributes: { 'app.draft.kind': 'form', 'app.outcome': 'invalid_after_retry' }, value: 1 }]);
		expect(await telemetry.metric('app.draft.generation.retries')).toEqual([{ attributes: { 'app.draft.kind': 'form' }, value: 1 }]);
	});

	it('counts a failed call to the model as a model error with no retry', async () => {
		await generateWorkflow(details, formKind, { client: clientReplying(new TypeError('fetch failed')), modelId: 'model' });

		expect(telemetry.span('draft.generate').attributes).toMatchObject({ 'app.outcome': 'model_error', 'app.generation.attempts': 1 });
		expect(await telemetry.metric('app.draft.generation.retries')).toEqual([]);
	});

	it('does not put anything the person typed on the span', async () => {
		await generateWorkflow(details, formKind, { client: clientReplying(text('{}'), text('{}')), modelId: 'model' });

		expect(JSON.stringify(telemetry.spans.getFinishedSpans().map((span) => span.attributes))).not.toContain('Apply for a licence');
	});
});
