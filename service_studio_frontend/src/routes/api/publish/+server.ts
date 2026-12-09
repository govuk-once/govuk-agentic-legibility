import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { parseWorkflow } from '$lib/schema/workflow/validate';
import { publishWorkflow } from '$lib/server/shared/workflow-server';
import type { RequestHandler } from './$types';

/*
	Publishes a workflow. The browser posts the assembled workflow here, and this sends it on to the workflow server.
	It goes through here, and not straight from the browser, so the address of the workflow server stays on the server.
	WORKFLOW_SERVER_URL is read when the app runs, not when it is built, so the app starts without it and only
	publishing needs it.

	The reply is { ok: true }, or { ok: false, message } with a message that can be shown to the person publishing.
*/
export const POST: RequestHandler = async ({ request, fetch }) => {
	const base = env.WORKFLOW_SERVER_URL?.trim();
	if (!base) {
		return json({ ok: false, message: 'Publishing is not set up: WORKFLOW_SERVER_URL is not set' }, { status: 503 });
	}

	const body = await request.json().catch(() => undefined);
	const parsed = parseWorkflow(body);
	if (!parsed.ok) {
		const first = parsed.issues[0];
		return json({ ok: false, message: `The workflow is not valid: ${first.path} ${first.message}` }, { status: 422 });
	}

	const result = await publishWorkflow(parsed.workflow, base, fetch);
	return json(result, { status: result.ok ? 200 : 502 });
};
