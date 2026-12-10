import type { Workflow } from '$lib/schema/workflow/workflow';

/*
	Sends a workflow to the workflow server, so it is live. The server keeps each process and the manifest apart, each
	under its id and version:

	  PUT {base}/api/v1/processes/{process_id}/{version}   the process file
	  PUT {base}/api/v1/workflows/{workflow_id}/{version}  the manifest

	The server takes each one as an uploaded file, so the JSON is sent as multipart form data in a part called file,
	named as in an example folder: {process_id}.json or workflow_manifest.json. A plain JSON body is refused with a
	422 that says the file field is missing.

	Every process is sent before the manifest, so the server never holds a manifest that lists a process it does not
	have. Sending stops at the first refusal, and the processes already sent are left there: sending the same version
	again replaces them, so trying again is safe.

	The address of the server is given by the caller, which reads it from WORKFLOW_SERVER_URL, so it is never written
	in the code or sent to the browser.
*/

export type PublishResult = { ok: true } | { ok: false; message: string };

// Joins the base address and the path, so a base with or without a slash at the end both work.
function urlOf(base: string, ...parts: string[]): string {
	return `${base.replace(/\/+$/, '')}/api/v1/${parts.map(encodeURIComponent).join('/')}`;
}

// Sends one file as an upload in the part called file, and says what went wrong when the server refuses it or cannot
// be reached. No content type is set, so fetch sets multipart/form-data with its boundary.
async function put(
	fetchFn: typeof fetch,
	url: string,
	content: unknown,
	fileName: string,
	what: string
): Promise<PublishResult> {
	const body = new FormData();
	body.append('file', new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }), fileName);

	let response: Response;
	try {
		response = await fetchFn(url, { method: 'PUT', body });
	} catch {
		return { ok: false, message: `The workflow server could not be reached while sending ${what}` };
	}
	if (response.ok) return { ok: true };

	// The server's own words are passed on when it gives any, cut short so a whole error page is not shown.
	const detail = (await response.text().catch(() => '')).trim().slice(0, 300);
	return {
		ok: false,
		message: `The workflow server refused ${what} (${response.status})${detail ? `: ${detail}` : ''}`
	};
}

/**
 * Sends every process of the workflow, then its manifest, to the workflow server at the base address. Returns ok when
 * the server took all of them, or the reason it stopped.
 */
export async function publishWorkflow(workflow: Workflow, base: string, fetchFn: typeof fetch = fetch): Promise<PublishResult> {
	for (const process of Object.values(workflow.processes)) {
		const sent = await put(
			fetchFn,
			urlOf(base, 'processes', process.process_id, process.version),
			process,
			`${process.process_id}.json`,
			`the process "${process.process_id}"`
		);
		if (!sent.ok) return sent;
	}

	// TEMPORARY: the workflow server answers 500 to a manifest whose defaults hold retry.backoff_coefficient or
	// retry.retry_on, though both are in its own schema, so every manifest is sent with empty defaults until it is
	// fixed. Calls then use the executor's own defaults. Remove this line, and its test, once the server takes them.
	const manifest = { ...workflow.manifest, defaults: {} };
	return put(
		fetchFn,
		urlOf(base, 'workflows', String(manifest.workflow_id), manifest.version),
		manifest,
		'workflow_manifest.json',
		'the workflow manifest'
	);
}
