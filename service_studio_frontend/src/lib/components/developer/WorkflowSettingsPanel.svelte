<script lang="ts">
	import DeveloperPanel from '$lib/components/developer/DeveloperPanel.svelte';
	import StepValuesForm from '$lib/components/developer/StepValuesForm.svelte';
	import WorkflowSettingsFields from '$lib/components/developer/WorkflowSettingsFields.svelte';
	import {
		withWorkflowSettings,
		workflowSettingsFieldIds,
		workflowSettingsFrom,
		workflowSettingsOf,
		workflowSettingsProblems
	} from '$lib/schema/frontend/workflow-settings';
	import { nextVersion } from '$lib/publishing/workflow-version';
	import type { WorkingProcess } from '$lib/schema/frontend/working-process';
	import type { Manifest } from '$lib/schema/workflow/workflow';

	/*
		The side panel of the developer view where the settings of the whole workflow are changed. The settings live in
		the manifest, so a change is handed back as a new manifest.
	*/
	interface Props {
		manifest: Manifest;
		// The version that is live, which a version typed here must be higher than.
		liveVersion?: string;
		// The journey, so the fields can say whether the run is long enough for its longest wait.
		process: WorkingProcess;
		// Called with the changed manifest when the settings pass their check.
		onApply: (manifest: Manifest) => void;
		onCancel: () => void;
	}

	let { manifest, liveVersion, process, onApply, onCancel }: Props = $props();

	const saved = $derived(workflowSettingsOf(manifest, liveVersion));

	// The version the workflow is published as when the version field is left empty.
	const automaticVersion = $derived(
		liveVersion === undefined ? manifest.version : nextVersion(liveVersion)
	);

	/**
	 * Reads and checks what is typed. When every field passes, the settings are written into a copy of the manifest
	 * and handed over. The problems are given back named by the id of their field, so focus can move to the first one.
	 */
	function apply(fields: FormData) {
		const settings = workflowSettingsFrom(fields);
		const problems = workflowSettingsProblems(settings, liveVersion);
		if (problems.length === 0) onApply(withWorkflowSettings(manifest, settings, liveVersion));
		return problems.map((problem) => ({
			field: workflowSettingsFieldIds[problem.field],
			message: problem.message
		}));
	}
</script>

<DeveloperPanel icon="workflow_settings" label="Workflow settings" title="Workflow settings">
	<StepValuesForm title="Workflow settings" onapply={apply} oncancel={onCancel}>
		{#snippet children(problemFor)}
			<WorkflowSettingsFields
				{saved}
				{automaticVersion}
				{process}
				problemFor={(field) => problemFor(workflowSettingsFieldIds[field])}
			/>
		{/snippet}
	</StepValuesForm>
</DeveloperPanel>
