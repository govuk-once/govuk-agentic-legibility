import { error } from '@sveltejs/kit';
import { openDraft, readOpenDraft, saveDraft, type SavedDraft } from '$lib/drafts/draft-store';
import { parseWorkflow } from '$lib/schema/workflow/validate';
import type { Workflow } from '$lib/schema/workflow/workflow';
import { checkLoadedForm } from '$lib/form-editor/schema/form-states';

/*
	Opens and saves the draft that the owner review works on. It is the draft open in this browser tab, which the
	editor saved when the form was sent on. Unlike the editor, the review needs a finished form, so the form is checked
	against the schema when it is opened.
*/

/**
 * Opens the draft open in this browser tab, for a review's layout to load, with its form checked against the schema.
 * A draft that cannot be opened stops the review with an error, and the review's error page says why: there was no
 * draft ready for owner review in the tab, or its form did not match the schema.
 */
export async function openDraftForReview(): Promise<{ draft: SavedDraft; workflow: Workflow }> {
	const id = readOpenDraft();
	const opened = id ? await openDraft(id) : undefined;
	if (!opened?.ok) {
		if (opened?.reason === 'unreadable')
			error(422, { message: 'The saved draft could not be read' });
		error(404, { message: 'There is no form in this browser tab' });
	}
	// Only Send to review leaves a draft at the owner review stage, and Send refuses a form with any problem. A draft
	// still being edited, reached by typing the address, is treated as nothing to review, so the owner review only
	// ever sees a form that passed every check.
	if (opened.draft.stage !== 'Owner review')
		error(404, { message: 'The form in this browser tab is still being edited' });

	const parsed = parseWorkflow(opened.draft.workflow);
	const form = checkLoadedForm(
		parsed.ok
			? { ok: true, workflow: parsed.workflow }
			: { ok: false, reason: 'invalid', issues: parsed.issues }
	);
	if (!form.ok) {
		const issues = form.reason === 'invalid' ? form.issues : [];
		error(422, { message: 'The form did not match the required format', issues });
	}
	return { draft: opened.draft, workflow: form.workflow };
}

/**
 * Saves the form from the owner review into its draft, at the owner review stage so the draft opens there when it is
 * picked again. Everything else is kept as it was, because the review does not add or take away steps or move boxes.
 * The promise is rejected when the browser will not store the draft.
 */
export async function saveReviewedForm(draft: SavedDraft, workflow: Workflow): Promise<void> {
	await saveDraft({ ...draft, stage: 'Owner review', workflow });
}
