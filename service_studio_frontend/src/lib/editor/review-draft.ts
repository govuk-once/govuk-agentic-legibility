import { error } from '@sveltejs/kit';
import { openDraft, readOpenDraft, saveDraft, type SavedDraft } from '$lib/drafts/draft-store';
import { parseWorkflow } from '$lib/schema/workflow/validate';
import type { Workflow } from '$lib/schema/workflow/workflow';

/*
	Opens and saves the draft that the owner review works on. It is the draft open in this browser tab, which the
	editor saved when the draft was sent on. Unlike the editor, the review needs a finished workflow, so it is checked
	against the schema when it is opened.
*/

/**
 * Opens the draft open in this browser tab, for the review page to load, with its workflow checked against the schema.
 * A draft that cannot be opened stops the review with an error, and the review's error page says why: there was no
 * draft ready for owner review in the tab, or its workflow did not match the schema.
 */
export async function openDraftForReview(): Promise<{ draft: SavedDraft; workflow: Workflow }> {
	const id = readOpenDraft();
	const opened = id ? await openDraft(id) : undefined;
	if (!opened?.ok) {
		if (opened?.reason === 'unreadable')
			error(422, { message: 'The saved draft could not be read' });
		error(404, { message: 'There is no draft in this browser tab' });
	}
	// Only Send to review leaves a draft at the owner review stage, and Send refuses one with any problem. A draft
	// still being edited, reached by typing the address, is treated as nothing to review, so the owner review only
	// ever sees a draft that passed every check.
	if (opened.draft.stage !== 'Owner review')
		error(404, { message: 'The draft in this browser tab is still being edited' });

	const parsed = parseWorkflow(opened.draft.workflow);
	if (!parsed.ok) {
		error(422, { message: 'The draft did not match the required format', issues: parsed.issues });
	}
	return { draft: opened.draft, workflow: parsed.workflow };
}

/**
 * Saves the workflow from the owner review into its draft, at the owner review stage so the draft opens there when it is
 * picked again. The name follows the workflow's description, because the owner can rename the service there. Everything
 * else is kept as it was, because the review does not add or take away steps or move boxes. The promise is rejected when
 * the browser will not store the draft.
 */
export async function saveReviewedDraft(draft: SavedDraft, workflow: Workflow): Promise<void> {
	await saveDraft({
		...draft,
		name: workflow.manifest.description,
		stage: 'Owner review',
		workflow
	});
}
