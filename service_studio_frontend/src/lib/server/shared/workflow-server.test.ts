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
	});

	it('sends each file as a multipart upload in the part called file', async () => {
		const fetchFn = fakeFetch([]);
		await publishWorkflow(workflow, 'https://wf.test', fetchFn);

		const uploaded = (call: number) => (fetchFn.mock.calls[call][1]?.body as FormData).get('file') as File;
		expect(uploaded(0).name).toBe('main.json');
		expect(JSON.parse(await uploaded(0).text())).toEqual(workflow.processes.main);
		expect(uploaded(2).name).toBe('workflow_manifest.json');
		expect(JSON.parse(await uploaded(2).text())).toEqual({ ...workflow.manifest, defaults: {} });
		// fetch must set the multipart content type itself, with the boundary, so none is given here.
		expect(fetchFn.mock.calls[0][1]?.headers).toBeUndefined();
	});

	it('stops at the first refusal and does not send the manifest', async () => {
		const fetchFn = fakeFetch([500]);
		const result = await publishWorkflow(workflow, 'https://wf.test', fetchFn);

		expect(result).toEqual({ ok: false, message: 'The workflow server refused the process "main" (500): nope' });
		expect(fetchFn).toHaveBeenCalledTimes(1);
	});

	// TEMPORARY: remove with the line in publishWorkflow that empties the defaults.
	it('sends the manifest with empty defaults while the workflow server cannot take them', async () => {
		const fetchFn = fakeFetch([]);
		const withDefaults = {
			...workflow,
			manifest: { ...workflow.manifest, defaults: { api_call: { retry: { backoff_coefficient: 2 } } } }
		} as unknown as Workflow;
		await publishWorkflow(withDefaults, 'https://wf.test', fetchFn);

		const manifest = (fetchFn.mock.calls[2][1]?.body as FormData).get('file') as File;
		expect(JSON.parse(await manifest.text()).defaults).toEqual({});
	});

	it('says when the server cannot be reached', async () => {
		const fetchFn = vi.fn(async () => {
			throw new TypeError('fetch failed');
		});
		const result = await publishWorkflow(workflow, 'https://wf.test', fetchFn);

		expect(result.ok).toBe(false);
	});
});
