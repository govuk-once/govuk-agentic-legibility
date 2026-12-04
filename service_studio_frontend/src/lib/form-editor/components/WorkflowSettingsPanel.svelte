<script lang="ts">
	import DeveloperPanel from '$lib/form-editor/components/DeveloperPanel.svelte';
	import StepValuesForm from '$lib/form-editor/components/StepValuesForm.svelte';
	import WorkflowSettingsFields from '$lib/form-editor/components/WorkflowSettingsFields.svelte';
	import {
		withWorkflowSettings,
		workflowSettingsFieldIds,
		workflowSettingsFrom,
		workflowSettingsOf,
		workflowSettingsProblems
	} from '$lib/schema/frontend/workflow-settings';
	import type { WorkingProcess } from '$lib/schema/frontend/working-process';
	import type { Manifest } from '$lib/schema/workflow/workflow';

	/*
		The side panel of the developer view where the settings of the whole workflow are changed. The settings live in
		the manifest, so a change is handed back as a new manifest.
	*/
	interface Props {
		manifest: Manifest;
		// The journey, so the fields can say whether the run is long enough for its longest wait.
		process: WorkingProcess;
		// Called with the changed manifest when the settings pass their check.
		onApply: (manifest: Manifest) => void;
		onCancel: () => void;
	}

	let { manifest, process, onApply, onCancel }: Props = $props();

	const saved = $derived(workflowSettingsOf(manifest));

	/**
	 * Reads and checks what is typed. When every field passes, the settings are written into a copy of the manifest
	 * and handed over. The problems are given back named by the id of their field, so focus can move to the first one.
	 */
	function apply(fields: FormData) {
		const settings = workflowSettingsFrom(fields);
		const problems = workflowSettingsProblems(settings);
		if (problems.length === 0) onApply(withWorkflowSettings(manifest, settings));
		return problems.map((problem) => ({ field: workflowSettingsFieldIds[problem.field], message: problem.message }));
	}
</script>

<DeveloperPanel icon="workflow_settings" label="Workflow settings" title="Workflow settings">
	<StepValuesForm title="Workflow settings" submitLabel="Apply changes" onmark={apply} oncancel={onCancel}>
		{#snippet children(problemFor)}
			<WorkflowSettingsFields {saved} {process} problemFor={(field) => problemFor(workflowSettingsFieldIds[field])} />
		{/snippet}
	</StepValuesForm>
</DeveloperPanel>
