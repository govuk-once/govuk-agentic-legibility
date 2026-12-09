import { describe, expect, it } from 'vitest';
import { placeholderApiCallDefaults } from '$lib/schema/frontend/placeholders';
import {
	withApiCallDefaults,
	workflowSettingsProblems,
	type WorkflowSettings
} from '$lib/schema/frontend/workflow-settings';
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

describe('workflowSettingsProblems', () => {
	const settings: WorkflowSettings = {
		runTimeout: '90',
		runTimeoutUnit: 'days',
		callTimeout: '15',
		attempts: '3',
		pauseBetween: '0',
		version: ''
	};
	const versionProblems = (version: string, liveVersion?: string) =>
		workflowSettingsProblems({ ...settings, version }, liveVersion).map(({ field }) => field);

	it.each([
		['an empty version', '', '0.3.24', []],
		['a higher version', '1.1.2', '0.3.24', []],
		['any version when nothing is live', '0.0.1', undefined, []],
		['text that is not a version', '1.2', '0.3.24', ['version']],
		['the live version', '0.3.24', '0.3.24', ['version']],
		['a lower version', '0.2.30', '0.3.24', ['version']]
	])('checks %s', (_, version, liveVersion, fields) => {
		expect(versionProblems(version, liveVersion)).toEqual(fields);
	});
});
