import { describe, expect, it } from 'vitest';
import { placeholderApiCallDefaults } from '$lib/schema/frontend/placeholders';
import { withApiCallDefaults } from '$lib/schema/frontend/workflow-settings';
import type { Manifest } from '$lib/schema/workflow/workflow';

function callDefaultsAfter(apiCall: Manifest['defaults']['api_call']) {
	const manifest = { defaults: { api_call: apiCall } } as Manifest;
	return withApiCallDefaults(manifest).defaults.api_call;
}

describe('withApiCallDefaults', () => {
	it.each([undefined, null])('fills in both when nothing is set (%s)', (apiCall) => {
		expect(callDefaultsAfter(apiCall)).toEqual(placeholderApiCallDefaults);
	});

	it('keeps what is set and fills in the rest', () => {
		const timeouts = { start_to_close: 'PT60S' };

		expect(callDefaultsAfter({ timeouts })).toEqual({
			timeouts,
			retry: placeholderApiCallDefaults.retry
		});
	});
});
