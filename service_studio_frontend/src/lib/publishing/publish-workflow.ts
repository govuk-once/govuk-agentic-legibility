import { strToU8, zipSync } from 'fflate';
import type { Workflow } from '$lib/schema/workflow/workflow';

/*
	What happens when a workflow is signed off and published. For now its files are downloaded as a zip, so developers
	can test them. Later they will be sent to the workflow server with an API call. Only publishWorkflow changes then,
	and downloadZip is deleted.
*/

/**
 * Publishes a workflow. The promise is rejected when it cannot be published, so the draft is kept.
 */
export async function publishWorkflow(workflow: Workflow): Promise<void> {
	const { id, version } = workflow.manifest;
	downloadZip(`${id}_${version}.zip`, workflowFiles(workflow));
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

function downloadZip(zipName: string, files: Record<string, string>): void {
	const contents = Object.fromEntries(
		Object.entries(files).map(([name, text]) => [name, strToU8(text)])
	);
	const url = URL.createObjectURL(new Blob([zipSync(contents)], { type: 'application/zip' }));

	const link = document.createElement('a');
	link.href = url;
	link.download = zipName;
	link.click();
	URL.revokeObjectURL(url);
}
