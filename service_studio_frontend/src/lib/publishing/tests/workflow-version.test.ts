import { describe, expect, it } from 'vitest';
import { isHigherVersion, publishVersion } from '$lib/publishing/workflow-version';
import type { Manifest } from '$lib/schema/workflow/workflow';

const manifestAt = (version: string, id = 'dwp.claim') => ({ id, version }) as Manifest;

describe('publishVersion', () => {
	it('keeps the version of a workflow with no live version', () => {
		expect(publishVersion(manifestAt('0.1.0'))).toEqual({ version: '0.1.0' });
	});

	it('raises the live version by one when no version was set', () => {
		expect(publishVersion(manifestAt('0.3.24'), manifestAt('0.3.24'))).toEqual({
			version: '0.3.25',
			replaces: '0.3.24'
		});
	});

	it('publishes the version a developer set', () => {
		expect(publishVersion(manifestAt('1.1.2'), manifestAt('0.3.24')).version).toBe('1.1.2');
	});

	it('keeps the version and replaces nothing when the id was changed', () => {
		expect(publishVersion(manifestAt('0.3.24', 'dwp.new_claim'), manifestAt('0.3.24'))).toEqual({
			version: '0.3.24'
		});
	});
});

describe('isHigherVersion', () => {
	it.each([
		['1.0.0', '0.9.12', true],
		['0.3.25', '0.3.24', true],
		['0.3.24', '0.3.24', false],
		['0.2.30', '0.3.24', false]
	])('%s is higher than %s: %s', (version, than, higher) => {
		expect(isHigherVersion(version, than)).toBe(higher);
	});
});
