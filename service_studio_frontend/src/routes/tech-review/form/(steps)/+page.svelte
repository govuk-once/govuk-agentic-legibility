<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import ReviewStep from '$lib/components/ReviewStep.svelte';
	import ErrorSummary from '$lib/form-editor/components/ErrorSummary.svelte';
	import WorkflowSettingsFields from '$lib/form-editor/components/WorkflowSettingsFields.svelte';
	import { techReviewSteps } from '$lib/form-editor/review-steps';
	import SaveDraftButton from '$lib/form-editor/components/SaveDraftButton.svelte';
	import { saveReviewedForm } from '$lib/form-editor/review-draft';
	import {
		withWorkflowSettings,
		workflowSettingsFieldIds,
		workflowSettingsFrom,
		workflowSettingsOf,
		workflowSettingsProblems,
		type WorkflowSettingsField,
		type WorkflowSettingsProblem
	} from '$lib/schema/frontend/workflow-settings';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The settings the form already holds, which fill the fields when the page opens. What is typed is read from the
	// fields when the person continues, and only written to the form when it passes its check.
	const saved = $derived(workflowSettingsOf(data.workflow.manifest));
	const process = $derived(data.workflow.processes[data.workflow.manifest.entry]);

	// The problems found when the person last tried to continue, shown only after that.
	let problems = $state<WorkflowSettingsProblem[]>([]);
	const problemFor = (field: WorkflowSettingsField) => problems.find((problem) => problem.field === field)?.message;

	let settingsForm = $state<HTMLFormElement>();

	/**
	 * Checks what is typed and, when every field passes, saves it into the draft. When any field has a problem nothing
	 * is saved, and the problems are listed at the top. Says whether the settings were saved.
	 */
	async function saveSettings(form: HTMLFormElement): Promise<boolean> {
		const settings = workflowSettingsFrom(new FormData(form));
		problems = workflowSettingsProblems(settings);
		if (problems.length > 0) return false;
		await saveReviewedForm(data.draft, { stage: 'Tech review', workflow: { ...data.workflow, manifest: withWorkflowSettings(data.workflow.manifest, settings) } });
		return true;
	}

	// Saves the settings and goes on to the Flex connections. The layout opened the form before the settings were
	// changed, so it is opened again to pick them up.
	async function continueToFlex(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		event.preventDefault();
		if (await saveSettings(event.currentTarget)) await goto(resolve('/tech-review/form/flex'), { invalidateAll: true });
	}

	// Saves the settings and stays on the page, so the developer can come back to the review later. The form is opened
	// again so the page holds what was just saved.
	async function saveSettingsDraft(): Promise<boolean> {
		if (!settingsForm || !(await saveSettings(settingsForm))) return false;
		await invalidateAll();
		return true;
	}
</script>

<svelte:head>
	<title>{problems.length > 0 ? 'Error: ' : ''}Workflow settings: Technical review | Service Studio</title>
</svelte:head>

<ReviewStep
	steps={techReviewSteps(['current', 'upcoming', 'upcoming', 'upcoming'])}
	heading="Workflow settings"
	hint="These apply to the whole journey. Individual steps can override the API call defaults later."
>
	<ErrorSummary problems={problems.map((problem) => ({ fieldId: workflowSettingsFieldIds[problem.field], message: problem.message }))} />

	<form id="workflow-settings" novalidate onsubmit={continueToFlex} bind:this={settingsForm}>
		<WorkflowSettingsFields {saved} {process} {problemFor} />
	</form>

	{#snippet actions()}
		<!-- Back leaves the technical review for the owner review that comes before it. Nothing typed here is saved
			unless Save draft is chosen first. -->
		<a class="govuk-link" href={resolve('/owner-review/form/review')}>Back</a>
		<SaveDraftButton onSave={saveSettingsDraft} />
		<button class="govuk-button govuk-!-margin-bottom-0" type="submit" form="workflow-settings">Continue to Flex connections</button>
	{/snippet}
</ReviewStep>
