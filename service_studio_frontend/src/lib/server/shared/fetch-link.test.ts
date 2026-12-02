import { SpanStatusCode } from '@opentelemetry/api';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLinkText } from '$lib/server/shared/fetch-link';
import { readLinks } from '$lib/server/shared/read-links';
import { useTestTelemetry } from '$lib/server/telemetry/testing';

const telemetry = useTestTelemetry();

afterEach(async () => {
	vi.unstubAllGlobals();
	await telemetry.reset();
});
afterAll(() => telemetry.shutdown());

// Makes fetch give these responses in turn, or throw when the next one is an error.
function stubFetch(...responses: (Response | Error)[]) {
	const fetch = vi.fn(async () => {
		const next = responses.shift();
		if (!next || next instanceof Error) throw next ?? new Error('No more responses');
		return next;
	});
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

describe('fetchLinkText', () => {
	it('records a link that was read, with its site', async () => {
		stubFetch(new Response('<p>Maternity Allowance</p>'));

		expect(await fetchLinkText('https://www.gov.uk/maternity-allowance')).toEqual({ url: 'https://www.gov.uk/maternity-allowance', text: 'Maternity Allowance' });

		const span = telemetry.span('link.fetch');
		expect(span.attributes).toEqual({ 'url.domain': 'www.gov.uk', 'app.link.outcome': 'ok', 'app.link.redirects': 0 });
		expect(span.status.code).toBe(SpanStatusCode.UNSET);
		expect(await telemetry.metric('app.link.fetches')).toEqual([{ attributes: { 'app.link.outcome': 'ok' }, value: 1 }]);
	});

	it('does not record the site of a link that is not on the list, and does not fetch it', async () => {
		const fetch = stubFetch();

		const result = await fetchLinkText('https://someones-blog.example/about');

		expect(result).toEqual({ url: 'https://someones-blog.example/about', error: 'That site is not on the list of sites the assistant can read' });
		expect(fetch).not.toHaveBeenCalled();
		expect(telemetry.span('link.fetch').attributes).toEqual({ 'app.link.outcome': 'not_allowed', 'app.link.redirects': 0 });
	});

	it('counts the redirects followed before one leaves the list', async () => {
		stubFetch(
			new Response(null, { status: 301, headers: { location: 'https://www.gov.uk/new' } }),
			new Response(null, { status: 302, headers: { location: 'https://elsewhere.example/' } })
		);

		await fetchLinkText('https://www.gov.uk/old');

		expect(telemetry.span('link.fetch').attributes).toMatchObject({ 'app.link.outcome': 'redirected_off_list', 'app.link.redirects': 2 });
	});

	it('marks the span as failed when the site answers with an error', async () => {
		stubFetch(new Response('Unavailable', { status: 503 }));

		expect(await fetchLinkText('https://www.gov.uk/x')).toEqual({ url: 'https://www.gov.uk/x', error: 'Responded with status 503' });

		const span = telemetry.span('link.fetch');
		expect(span.status.code).toBe(SpanStatusCode.ERROR);
		expect(span.attributes).toMatchObject({ 'app.link.outcome': 'http_error', 'error.type': 'http_error' });
	});

	it('tells a time-out apart from another network failure', async () => {
		stubFetch(new DOMException('The operation was aborted due to timeout', 'TimeoutError'), new TypeError('fetch failed'));

		expect(await fetchLinkText('https://www.gov.uk/slow')).toEqual({ url: 'https://www.gov.uk/slow', error: 'The operation was aborted due to timeout' });
		await fetchLinkText('https://www.gov.uk/down');

		expect(await telemetry.metric('app.link.fetches')).toEqual([
			{ attributes: { 'app.link.outcome': 'timeout' }, value: 1 },
			{ attributes: { 'app.link.outcome': 'network_error' }, value: 1 }
		]);
	});
});

describe('readLinks', () => {
	it('reads the links inside one links.read span, with a child span for each link', async () => {
		stubFetch(new Response('<p>Page</p>'));

		const { warnings } = await readLinks(['https://www.gov.uk/a', '', 'https://elsewhere.example/b']);

		expect(warnings).toHaveLength(1);
		const parent = telemetry.span('links.read');
		expect(parent.attributes).toEqual({ 'app.links.count': 2, 'app.links.unread': 1 });

		const children = telemetry.spans.getFinishedSpans().filter((span) => span.name === 'link.fetch');
		expect(children).toHaveLength(2);
		for (const child of children) expect(child.parentSpanContext?.spanId).toBe(parent.spanContext().spanId);
	});
});
