import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { saveDraft, setOpenDraft } from '$lib/drafts/draft-store';
import type { Workflow } from '$lib/schema/workflow/workflow';
import { totalSteps } from '$lib/form-editor/form-counts';

/**
 * Saves a generated form or service as a new draft, marks it as the draft open in this browser tab, and opens it in the
 * editor. Says whether it did, because the browser may refuse to store the draft.
 */
export async function editAsNewDraft(workflow: Workflow): Promise<boolean> {
	const id = crypto.randomUUID();
	try {
		await saveDraft({
			id,
			name: workflow.manifest.description,
			stage: 'Edit',
			steps: totalSteps(workflow.processes),
			workflow,
			positions: {}
		});
	} catch {
		return false;
	}
	setOpenDraft(id);

	await goto(resolve('/edit'));
	return true;
}
