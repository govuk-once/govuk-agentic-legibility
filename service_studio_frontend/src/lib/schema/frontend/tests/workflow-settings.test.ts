import { describe, expect, it } from 'vitest';
import { placeholderApiCallDefaults } from '$lib/schema/frontend/placeholders';
import {
	withApiCallDefaults,
	workflowSettingsProblems,
	type WorkflowSettings
} from '$lib/schema/frontend/workflow-settings';
import type { ActivityDefaults, Manifest } from '$lib/schema/workflow/workflow';

function callDefaultsAfter(apiCall?: ActivityDefaults) {
	const manifest = { defaults: apiCall ? { api_call: apiCall } : {} } as unknown as Manifest;
	return withApiCallDefaults(manifest).defaults.api_call;
}

describe('withApiCallDefaults', () => {
	it('fills in both when nothing is set', () => {
		expect(callDefaultsAfter()).toEqual(placeholderApiCallDefaults);
	});

	it('keeps defaults for other activity types', () => {
		const notify = { timeouts: { start_to_close: 'PT5S' } };
		const manifest = { defaults: { notify } } as unknown as Manifest;
		expect(withApiCallDefaults(manifest).defaults).toEqual({
			notify,
			api_call: placeholderApiCallDefaults
		});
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
		version: '',
		identifier: ''
	};
	const live = { id: 'dwp.claim', version: '0.3.24' } as Manifest;
	const problemFields = (typed: Partial<WorkflowSettings>, liveManifest: Manifest | undefined) =>
		workflowSettingsProblems({ ...settings, ...typed }, liveManifest).map(({ field }) => field);

	it.each([
		['an empty version', { version: '' }, live, []],
		['a higher version', { version: '1.1.2' }, live, []],
		['any version when nothing is live', { version: '0.0.1' }, undefined, []],
		['any version when the id is new', { version: '0.0.1', identifier: 'dwp.new_claim' }, live, []],
		['text that is not a version', { version: '1.2' }, live, ['version']],
		['the live version', { version: '0.3.24' }, live, ['version']],
		['a lower version', { version: '0.2.30' }, live, ['version']],
		['text that is not an id', { identifier: 'new claim' }, live, ['identifier']]
	])('checks %s', (_, typed, liveManifest, fields) => {
		expect(problemFields(typed, liveManifest)).toEqual(fields);
	});
});
