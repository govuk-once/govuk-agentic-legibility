import { describe, expect, it, vi } from 'vitest';
import type { Workflow } from '$lib/schema/workflow/workflow';
import { publishWorkflow } from '$lib/server/shared/workflow-server';

// Only the keys the publisher reads matter here, so the workflow is cast rather than built in full.
const workflow = {
	manifest: { workflow_id: 'dwp.ma1', version: '1.2.0', processes: [] },
	processes: {
		main: { process_id: 'main', version: '1.2.0' },
		'sub process': { process_id: 'sub process', version: '1.0.0' }
	}
} as unknown as Workflow;

function fakeFetch(statuses: number[]) {
	return vi.fn<typeof fetch>(async () => new Response('nope', { status: statuses.shift() ?? 200 }));
}

describe('publishWorkflow', () => {
	it('puts every process and then the manifest', async () => {
		const fetchFn = fakeFetch([]);
		const result = await publishWorkflow(workflow, 'https://wf.test/', fetchFn);

		expect(result).toEqual({ ok: true });
		expect(fetchFn.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
			['https://wf.test/api/v1/processes/main/1.2.0', 'PUT'],
			['https://wf.test/api/v1/processes/sub%20process/1.0.0', 'PUT'],
			['https://wf.test/api/v1/workflows/dwp.ma1/1.2.0', 'PUT']
		]);
		expect(JSON.parse(fetchFn.mock.calls[2][1]?.body as string)).toEqual(workflow.manifest);
	});

	it('stops at the first refusal and does not send the manifest', async () => {
		const fetchFn = fakeFetch([500]);
		const result = await publishWorkflow(workflow, 'https://wf.test', fetchFn);

		expect(result).toEqual({ ok: false, message: 'The workflow server refused the process "main" (500): nope' });
		expect(fetchFn).toHaveBeenCalledTimes(1);
	});

	it('says when the server cannot be reached', async () => {
		const fetchFn = vi.fn(async () => {
			throw new TypeError('fetch failed');
		});
		const result = await publishWorkflow(workflow, 'https://wf.test', fetchFn);

		expect(result.ok).toBe(false);
	});
});
