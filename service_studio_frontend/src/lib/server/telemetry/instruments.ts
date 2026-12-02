import { metrics, type Attributes } from '@opentelemetry/api';
import { DEFAULT_SERVICE_NAME } from '$lib/server/telemetry/config';

/*
	Every metric the server records, in one place, so the names and attributes that CloudWatch dashboards and alarms
	depend on are easy to find. Names follow the OpenTelemetry semantic conventions where one exists, and start with
	app. where they are our own.

	Keep attributes to a handful of known values. CloudWatch charges for each different set of attribute values, so
	never use a draft id, a name a person typed, or a whole address.

	Each instrument is made the first time it is used, not when this file loads, because the metrics API, unlike
	tracing, does not pass on to an SDK that is started later.
*/

function once<T>(create: () => T): () => T {
	let made: T | undefined;
	return () => (made ??= create());
}

const meter = () => metrics.getMeter(DEFAULT_SERVICE_NAME);

// Bucket boundaries recommended by the semantic conventions for model calls, which can take minutes and use tens of
// thousands of tokens, far past the default buckets.
const MODEL_DURATION_BUCKETS = [0.01, 0.02, 0.04, 0.08, 0.16, 0.32, 0.64, 1.28, 2.56, 5.12, 10.24, 20.48, 40.96, 81.92, 163.84];
const TOKEN_BUCKETS = [1, 4, 16, 64, 256, 1024, 4096, 16384, 65536, 262144];

const requestDuration = once(() =>
	meter().createHistogram('http.server.request.duration', { description: 'Duration of HTTP server requests.', unit: 's' })
);

const modelDuration = once(() =>
	meter().createHistogram('gen_ai.client.operation.duration', {
		description: 'Duration of a call to the model.',
		unit: 's',
		advice: { explicitBucketBoundaries: MODEL_DURATION_BUCKETS }
	})
);

const tokenUsage = once(() =>
	meter().createHistogram('gen_ai.client.token.usage', {
		description: 'Tokens used by a call to the model.',
		unit: '{token}',
		advice: { explicitBucketBoundaries: TOKEN_BUCKETS }
	})
);

const draftGenerations = once(() =>
	meter().createCounter('app.draft.generations', { description: 'Drafts asked for at onboarding, by how it ended.', unit: '{draft}' })
);

const generationRetries = once(() =>
	meter().createCounter('app.draft.generation.retries', {
		description: 'Corrective second tries made because the first reply did not pass the check.',
		unit: '{retry}'
	})
);

const linkFetches = once(() =>
	meter().createCounter('app.link.fetches', { description: 'Links read for a draft, by how it ended.', unit: '{link}' })
);

const linkFetchDuration = once(() =>
	meter().createHistogram('app.link.fetch.duration', { description: 'Time taken to read one link for a draft.', unit: 's' })
);

// The HTTP methods the semantic conventions name. Anything else is counted as _OTHER, so a strange method cannot
// make a new series.
const KNOWN_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'CONNECT', 'OPTIONS', 'TRACE', 'PATCH']);

export function normaliseMethod(method: string): string {
	return KNOWN_METHODS.has(method) ? method : '_OTHER';
}

/**
 * Records how long the server took to answer a request. The route is the SvelteKit route id, such as
 * /edit-form/[slug], and never the address, so each route is one series however many drafts there are.
 */
export function recordRequestDuration(seconds: number, method: string, routeId: string | null, status: number): void {
	requestDuration().record(seconds, {
		'http.request.method': normaliseMethod(method),
		'http.route': routeId ?? 'unmatched',
		'http.response.status_code': status
	});
}

export type ModelCall = {
	model: string;
	seconds: number;
	// The class of the error when the call failed, such as RateLimitError. Left out when it worked.
	errorType?: string;
	inputTokens?: number;
	outputTokens?: number;
};

/** Records one call to the model: how long it took, and the tokens it used when it worked. */
export function recordModelCall({ model, seconds, errorType, inputTokens, outputTokens }: ModelCall): void {
	const attributes: Attributes = {
		'gen_ai.operation.name': 'chat',
		'gen_ai.provider.name': 'aws.bedrock',
		'gen_ai.request.model': model
	};
	modelDuration().record(seconds, errorType ? { ...attributes, 'error.type': errorType } : attributes);
	if (inputTokens !== undefined) tokenUsage().record(inputTokens, { ...attributes, 'gen_ai.token.type': 'input' });
	if (outputTokens !== undefined) tokenUsage().record(outputTokens, { ...attributes, 'gen_ai.token.type': 'output' });
}

// How asking for a draft ended. A reply that still failed the check after the second try is invalid_after_retry,
// and a call to the model that failed, such as a bad token or no network, is model_error.
export type GenerationOutcome = 'success' | 'invalid_after_retry' | 'model_error';

/** Records one draft asked for at onboarding, and the retry when a second try was needed. */
export function recordDraftGeneration(kind: string, outcome: GenerationOutcome, attempts: number): void {
	draftGenerations().add(1, { 'app.draft.kind': kind, 'app.outcome': outcome });
	if (attempts > 1) generationRetries().add(attempts - 1, { 'app.draft.kind': kind });
}

// How reading a link ended. These are the reasons fetch-link.ts can give, grouped so each is one series.
export type LinkOutcome = 'ok' | 'not_allowed' | 'redirected_off_list' | 'too_many_redirects' | 'http_error' | 'timeout' | 'network_error';

/** Records one link read for a draft, and how long it took. */
export function recordLinkFetch(outcome: LinkOutcome, seconds: number): void {
	linkFetches().add(1, { 'app.link.outcome': outcome });
	linkFetchDuration().record(seconds, { 'app.link.outcome': outcome });
}
