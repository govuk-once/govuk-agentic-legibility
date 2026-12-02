import type { Span } from '@opentelemetry/api';
import { describe, expect, it } from 'vitest';
import { REDACTED, redactOutgoingRequest, redactQuery } from '$lib/server/telemetry/redact';

describe('redactQuery', () => {
	it('leaves an address with no query string as it is', () => {
		expect(redactQuery('https://www.gov.uk/maternity-allowance')).toBe('https://www.gov.uk/maternity-allowance');
	});

	it('replaces the whole query string, not only the keys known to be secret', () => {
		expect(redactQuery('https://www.gov.uk/search?q=my+name&page=2')).toBe(`https://www.gov.uk/search?${REDACTED}`);
	});

	it('drops a fragment', () => {
		expect(redactQuery('https://www.gov.uk/guide#section')).toBe('https://www.gov.uk/guide');
	});

	it('replaces something that is not a whole address', () => {
		expect(redactQuery('not a url')).toBe(REDACTED);
	});
});

describe('redactOutgoingRequest', () => {
	function fakeSpan() {
		const attributes: Record<string, unknown> = {};
		const span = { setAttribute: (key: string, value: unknown) => ((attributes[key] = value), span) } as unknown as Span;
		return { span, attributes };
	}

	it('overwrites the recorded address and query string', () => {
		const { span, attributes } = fakeSpan();
		redactOutgoingRequest(span, { origin: 'https://www.gov.uk', path: '/apply?ref=AB123' });
		expect(attributes).toEqual({ 'url.full': `https://www.gov.uk/apply?${REDACTED}`, 'url.query': REDACTED });
	});

	it('only overwrites the address when there is no query string', () => {
		const { span, attributes } = fakeSpan();
		redactOutgoingRequest(span, { origin: 'https://bedrock-runtime.eu-west-2.amazonaws.com', path: '/model/x/invoke' });
		expect(attributes).toEqual({ 'url.full': 'https://bedrock-runtime.eu-west-2.amazonaws.com/model/x/invoke' });
	});
});
