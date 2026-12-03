<script lang="ts">
	import EditCardHeader from '$lib/form-editor/components/EditCardHeader.svelte';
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

<div class="workflow-settings-panel" role="group" aria-label="Workflow settings, editing">
	<div class="workflow-settings-panel__header">
		<EditCardHeader icon="workflow_settings" label="Workflow settings" />
	</div>

	<div class="workflow-settings-panel__body">
		<StepValuesForm title="Workflow settings" submitLabel="Apply changes" onmark={apply} oncancel={onCancel}>
			{#snippet children(problemFor)}
				<div class="workflow-settings-panel__fields">
					<WorkflowSettingsFields {saved} {process} problemFor={(field) => problemFor(workflowSettingsFieldIds[field])} />
				</div>
			{/snippet}
		</StepValuesForm>
	</div>
</div>

<style>
	.workflow-settings-panel {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
		background-color: #ffffff;
		font-family: 'GDS Transport', arial, sans-serif;
	}

	/* The heading has no line under it, as on an edit card. There is no padding below it, because the body under it
		starts with its own. */
	.workflow-settings-panel__header {
		padding: 20px 20px 0;
	}

	.workflow-settings-panel__body {
		flex: 1 1 auto;
		overflow-y: auto;
		padding: 20px;
	}

	/* The buttons sit below the fields with a line above them, as on an edit card. */
	.workflow-settings-panel__fields {
		margin-bottom: 20px;
		padding-bottom: 20px;
		border-bottom: 1px solid #b1b4b6;
	}
</style>
