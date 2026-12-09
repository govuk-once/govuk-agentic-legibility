import { SpanKind, type Attributes } from '@opentelemetry/api';
import { AnthropicError, APIError } from '@anthropic-ai/sdk';
import type Anthropic from '@anthropic-ai/sdk';
import { recordModelCall, type GenerationOutcome } from '$lib/server/telemetry/instruments';
import { errorType, logError, recordSpanError, tracer } from '$lib/server/telemetry/telemetry';

/*
	Asks the model for JSON, checks it, and tries once more if the check fails. The service and the form
	onboarding both need this, and the only things that differ between them are the prompt and the check, so those
	are passed in. The model client is passed in too, so the retry can be tested without calling Amazon Bedrock.

	Each call to the model is one span named "chat <model>", following the OpenTelemetry conventions for generative
	AI, with the tokens it used. Each check of a reply is a generation.check span beside it. Neither ever records the
	prompt or the reply.
*/

// One problem found by a check: where it is and what is wrong. It is the same shape the schema checks use.
export type GenerationIssue = { path: string; message: string };

// The result of checking what the model replied: the value that was built from it, or every problem found.
export type CheckResult<T> = { ok: true; value: T } | { ok: false; issues: GenerationIssue[] };

// What generateJson gives back: the result, how many calls to the model were made, and how it ended.
export type GenerateJsonResult<T> = CheckResult<T> & {
	attempts: number;
	outcome: GenerationOutcome;
};

// What a reply from the model carries, as much of it as is used. The usage and stop reason are only recorded in
// telemetry, so they are optional and a test's fake client can leave them out.
export type ModelReply = {
	content: Anthropic.ContentBlock[];
	id?: string;
	stop_reason?: Anthropic.StopReason | null;
	usage?: Pick<Anthropic.Usage, 'input_tokens' | 'output_tokens'> &
		Partial<Pick<Anthropic.Usage, 'cache_read_input_tokens' | 'cache_creation_input_tokens'>>;
};

// The part of the model client that is used, which the Bedrock client fits.
export type ModelClient = {
	messages: {
		stream: (params: {
			model: string;
			max_tokens: number;
			system: string;
			messages: Anthropic.MessageParam[];
		}) => {
			finalMessage: () => Promise<ModelReply>;
		};
	};
};

export type GenerateJsonOptions<T> = {
	client: ModelClient;
	model: string;
	maxTokens: number;
	system: string;
	// The messages to start from. They are copied, so the caller's list is never changed.
	messages: Anthropic.MessageParam[];
	// Turns what the model replied into a value, or says what is wrong with it. It gets the parsed JSON.
	check: (parsed: unknown) => CheckResult<T>;
};

/**
 * Sends the messages to the model and checks the JSON in its reply. If the check fails, one more turn is
 * made that tells the model exactly which problems were found and asks it to reply again, and the result of that
 * second try is the answer. A failure of the call itself, such as a bad token or no network, is returned as a
 * problem and not thrown, because the model is an outside system and its failures are expected. That failure is
 * logged with its cause, which the problem shown to the person does not carry.
 */
export async function generateJson<T>({
	client,
	model,
	maxTokens,
	system,
	messages: startMessages,
	check
}: GenerateJsonOptions<T>): Promise<GenerateJsonResult<T>> {
	const messages = [...startMessages];
	let attempts = 0;

	try {
		attempts = 1;
		const first = await requestJson(
			{ client, model, maxTokens, system, messages, check },
			attempts
		);
		if (first.result.ok) return { ...first.result, attempts, outcome: 'success' };

		// One corrective turn: tell the model exactly what failed and ask it to try again.
		messages.push({ role: 'assistant', content: first.content });
		messages.push({
			role: 'user',
			content: `That did not match the required format. Problems: ${summariseIssues(first.result.issues)} Reply again with corrected JSON only.`
		});

		attempts = 2;
		const second = (
			await requestJson({ client, model, maxTokens, system, messages, check }, attempts)
		).result;
		return { ...second, attempts, outcome: second.ok ? 'success' : 'invalid_after_retry' };
	} catch (error) {
		// A bad or expired token, a network failure or an unavailable region all throw here and never produce
		// anything to check, so they are reported in the same way as a check that failed.
		logError('The call to Claude on Amazon Bedrock failed', error, {
			'gen_ai.request.model': model,
			'app.generation.attempt': attempts,
			...apiErrorAttributes(error)
		});
		const message =
			error instanceof AnthropicError ? error.message : 'Could not reach Claude on Amazon Bedrock.';
		return { ok: false, issues: [{ path: '(root)', message }], attempts, outcome: 'model_error' };
	}
}

/**
 * Makes one request and checks the reply. The reply is also returned as the model wrote it, so it can be
 * sent back to the model if a second try is needed.
 */
async function requestJson<T>(
	{ client, model, maxTokens, system, messages, check }: GenerateJsonOptions<T>,
	attempt: number
): Promise<{ result: CheckResult<T>; content: Anthropic.ContentBlock[] }> {
	const message = await callModel({ client, model, maxTokens, system, messages }, attempt);
	return { result: checkReply(message, check, attempt), content: message.content };
}

/**
 * One call to the model, in a "chat <model>" span. The duration and tokens are recorded as metrics too, and a call
 * that throws is recorded with the kind of error, its HTTP status and the Bedrock request id.
 */
async function callModel(
	{ client, model, maxTokens, system, messages }: Omit<GenerateJsonOptions<unknown>, 'check'>,
	attempt: number
): Promise<ModelReply> {
	const attributes: Attributes = {
		'gen_ai.operation.name': 'chat',
		'gen_ai.provider.name': 'aws.bedrock',
		'gen_ai.request.model': model,
		'gen_ai.request.max_tokens': maxTokens,
		'app.generation.attempt': attempt
	};

	return tracer.startActiveSpan(
		`chat ${model}`,
		{ kind: SpanKind.CLIENT, attributes },
		async (span) => {
			const started = performance.now();
			try {
				const message = await client.messages
					.stream({ model, max_tokens: maxTokens, system, messages })
					.finalMessage();
				const { usage } = message;

				span.setAttributes({
					...(message.id ? { 'gen_ai.response.id': message.id } : {}),
					...(message.stop_reason
						? { 'gen_ai.response.finish_reasons': [message.stop_reason] }
						: {}),
					...(usage
						? {
								'gen_ai.usage.input_tokens': usage.input_tokens,
								'gen_ai.usage.output_tokens': usage.output_tokens
							}
						: {}),
					...(usage?.cache_read_input_tokens
						? { 'gen_ai.usage.cache_read.input_tokens': usage.cache_read_input_tokens }
						: {}),
					...(usage?.cache_creation_input_tokens
						? { 'gen_ai.usage.cache_creation.input_tokens': usage.cache_creation_input_tokens }
						: {})
				});
				recordModelCall({
					model,
					seconds: (performance.now() - started) / 1000,
					inputTokens: usage?.input_tokens,
					outputTokens: usage?.output_tokens
				});
				return message;
			} catch (error) {
				recordSpanError(span, error);
				span.setAttributes(apiErrorAttributes(error));
				recordModelCall({
					model,
					seconds: (performance.now() - started) / 1000,
					errorType: errorType(error)
				});
				throw error;
			} finally {
				span.end();
			}
		}
	);
}

/**
 * Parses the reply as JSON and runs the check on it, in a generation.check span that says whether it passed and how
 * many problems were found. The problems themselves are not recorded, because they can quote what the model wrote.
 */
function checkReply<T>(
	message: ModelReply,
	check: (parsed: unknown) => CheckResult<T>,
	attempt: number
): CheckResult<T> {
	return tracer.startActiveSpan(
		'generation.check',
		{ attributes: { 'app.generation.attempt': attempt } },
		(span) => {
			try {
				const textBlock = message.content.find(
					(block): block is Anthropic.TextBlock => block.type === 'text'
				);

				let parsed: unknown;
				try {
					parsed = textBlock ? JSON.parse(textBlock.text) : undefined;
				} catch {
					parsed = undefined;
				}

				const result: CheckResult<T> =
					parsed === undefined
						? {
								ok: false,
								issues: [{ path: '(root)', message: 'The response was not valid JSON.' }]
							}
						: check(parsed);

				span.setAttributes({
					'app.check.json_valid': parsed !== undefined,
					'app.check.outcome': result.ok ? 'passed' : 'failed',
					'app.check.issue_count': result.ok ? 0 : result.issues.length
				});
				return result;
			} finally {
				span.end();
			}
		}
	);
}

// The HTTP status and Bedrock request id of a failed call, when the SDK had a response to read them from. The request
// id is what AWS support asks for, and Bedrock sends it as x-amzn-requestid.
function apiErrorAttributes(error: unknown): Attributes {
	if (!(error instanceof APIError)) return {};
	const requestId = error.headers?.get('x-amzn-requestid') ?? error.requestID;
	return {
		...(error.status !== undefined ? { 'http.response.status_code': error.status } : {}),
		...(requestId ? { 'aws.request_id': requestId } : {})
	};
}

// Writes the problems as one line, for the message that asks the model to try again.
function summariseIssues(issues: GenerationIssue[]): string {
	return issues.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
}
