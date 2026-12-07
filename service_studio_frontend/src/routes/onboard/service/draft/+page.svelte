<script lang="ts">
	import { resolve } from '$app/paths';
	import OnboardDraftPage from '$lib/components/onboarding/OnboardDraftPage.svelte';
	import { editAsNewDraft } from '$lib/editor/new-draft';
	import { stepCounts } from '$lib/editor/step-counts';
	import type { ActionData } from './$types';

	let { form }: { form: ActionData } = $props();

	// The process the draft opens on. The checks have already confirmed that the manifest's entry process exists.
	const process = $derived(
		form?.success ? form.workflow.processes[form.workflow.manifest.entry] : undefined
	);

	// Counted in the same way as the toolbar of the editor, so the numbers here match the ones it shows.
	const counts = $derived(process ? stepCounts(process) : undefined);
</script>

<svelte:head>
	<title>Review the first draft | Service Studio</title>
</svelte:head>

<OnboardDraftPage
	result={form}
	subject="service"
	detailsHref={resolve('/onboard/service/details')}
	stepTotal={counts?.steps ?? 0}
	branchCount={counts?.branches ?? 0}
	onEdit={async () => (form?.success ? editAsNewDraft(form.workflow) : false)}
/>
