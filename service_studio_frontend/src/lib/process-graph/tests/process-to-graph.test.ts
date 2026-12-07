import { describe, expect, it } from 'vitest';
import { processToGraph, visibleGraph } from '$lib/process-graph/process-to-graph';
import type { WorkingProcess } from '$lib/schema/frontend/working-process';
import { exceptionStatus } from '$lib/schema/workflow/end-state';

// Tells whether an end is drawn, with the error states shown so that nothing else hides it.
function isDrawn(status: string, joined: boolean): boolean {
	const process = {
		start: 'hello',
		states: {
			hello: { state_type: 'output', ...(joined ? { next: 'finish' } : {}) },
			finish: { state_type: 'end', status }
		}
	} as unknown as WorkingProcess;
	const shown = visibleGraph(processToGraph(process), { showErrorRoutes: true });
	return shown.nodes.some((node) => node.id === 'finish');
}

describe('visibleGraph', () => {
	it.each([
		['hides an exception end joined to nothing', exceptionStatus, false, false],
		['shows an exception end that a step leads to', exceptionStatus, true, true],
		['shows any other end joined to nothing', 'success', false, true]
	])('%s', (_, status, joined, drawn) => {
		expect(isDrawn(status, joined)).toBe(drawn);
	});
});
