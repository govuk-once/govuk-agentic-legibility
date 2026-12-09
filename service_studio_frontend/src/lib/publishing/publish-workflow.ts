import { resolve } from '$app/paths';
import type { Workflow } from '$lib/schema/workflow/workflow';

/*
	What happens when a workflow is signed off and published. It is posted to this app's own /api/publish, which sends
	it on to the workflow server, so the workflow server's address stays on the server.
*/

/**
 * Publishes a workflow. The promise is rejected with an Error whose message can be shown to the person publishing when
 * it cannot be published, so the draft is kept.
 */
export async function publishWorkflow(workflow: Workflow): Promise<void> {
	let response: Response;
	try {
		response = await fetch(resolve('/api/publish'), {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(workflow)
		});
	} catch {
		throw new Error('Publishing failed because Service Studio could not be reached');
	}

	const result: { ok: boolean; message?: string } = await response
		.json()
		.catch(() => ({ ok: false }));
	if (!result.ok) {
		throw new Error(result.message ?? `Publishing failed (${response.status})`);
	}
}

/**
 * Splits a workflow into the separate files the workflow server needs, as file names and their JSON: the manifest, and
 * one file for each process. They are named in the same way as the files of an example.
 */
export function workflowFiles({ manifest, processes }: Workflow): Record<string, string> {
	const files: Record<string, string> = { 'workflow_manifest.json': toJson(manifest) };
	for (const [processId, process] of Object.entries(processes)) {
		files[`${processId}.json`] = toJson(process);
	}
	return files;
}

function toJson(content: unknown): string {
	return `${JSON.stringify(content, null, 2)}\n`;
}
