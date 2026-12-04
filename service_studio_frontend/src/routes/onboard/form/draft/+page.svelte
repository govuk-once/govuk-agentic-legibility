<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import OnboardDraftPage from '$lib/components/OnboardDraftPage.svelte';
	import { noReviewProgress, saveDraft, setOpenDraft } from '$lib/drafts/draft-store';
	import { formCounts } from '$lib/form-editor/form-counts';
	import type { ActionData } from './$types';

	let { form }: { form: ActionData } = $props();

	// The process the draft opens on. The checks have already confirmed that the manifest's entry process exists.
	const process = $derived(form?.success ? form.workflow.processes[form.workflow.manifest.entry] : undefined);

	// Counted in the same way as the toolbar of the form editor, so the numbers here match the ones it shows.
	const counts = $derived(process ? formCounts(process) : undefined);

	/**
	 * Saves the generated form as a new draft, marks it as the draft open in this browser tab, and opens it in the form
	 * editor. Says whether it did, because the browser may refuse to store the draft.
	 */
	async function openInEditor(): Promise<boolean> {
		if (!form?.success) return false;
		const { workflow } = form;
		const id = crypto.randomUUID();
		try {
			await saveDraft({ id, name: workflow.manifest.description, stage: 'Edit', steps: counts?.steps ?? 0, workflow, positions: {}, reviewProgress: noReviewProgress });
		} catch {
			return false;
		}
		setOpenDraft(id);

		await goto(resolve('/edit-form/draft'));
		return true;
	}
</script>

<svelte:head>
	<title>Review the first draft | Service Studio</title>
</svelte:head>

<OnboardDraftPage
	result={form}
	subject="form"
	detailsHref={resolve('/onboard/form/details')}
	stepTotal={counts?.steps ?? 0}
	branchCount={counts?.branches ?? 0}
	onEdit={openInEditor}
/>
