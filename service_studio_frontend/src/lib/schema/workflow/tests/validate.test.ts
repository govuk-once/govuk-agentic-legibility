import { describe, expect, it } from 'vitest';
import type { WorkingProcess } from '$lib/schema/frontend/working-process';
import { exceptionStatus } from '$lib/schema/workflow/end-state';
import { journeyErrors } from '$lib/schema/workflow/validate';

// A finished journey with one more end that nothing leads to.
function processWithLooseEnd(status: string) {
	return {
		process_id: 'main',
		version: '0.1.0',
		start: 'hello',
		vars: {},
		states: {
			hello: { state_type: 'output', channel: 'transcript', message: 'Hello', next: 'done' },
			done: { state_type: 'end', status: 'success' },
			loose: { state_type: 'end', status }
		}
	} as WorkingProcess;
}

describe('journeyErrors', () => {
	it('lets an exception end be joined to nothing', () => {
		expect(journeyErrors(processWithLooseEnd(exceptionStatus))).toEqual([]);
	});

	it('finds any other end that is joined to nothing', () => {
		expect(journeyErrors(processWithLooseEnd('success'))).toMatchObject([
			{ state: 'loose', kind: 'not_joined' }
		]);
	});
});
