import { describe, expect, it } from 'vitest';
import { ownerDetailsOf, withOwnerDetails } from '$lib/schema/frontend/owner-details';
import type { Manifest } from '$lib/schema/workflow/workflow';

const manifest = { description: 'Apply for a licence', metadata: {} } as unknown as Manifest;

describe('withOwnerDetails', () => {
	it.each([
		['keeps the description when no service name is given', '', 'Apply for a licence'],
		['renames the service when a name is given', ' Renew a licence ', 'Renew a licence']
	])('%s', (_, serviceName, description) => {
		const details = { ...ownerDetailsOf(manifest), serviceName };
		expect(withOwnerDetails(manifest, details).description).toBe(description);
	});
});
