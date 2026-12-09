<script lang="ts">
	import ModuleIcon from '$lib/components/modules/ModuleIcon.svelte';
	import { describeDuration } from '$lib/process-graph/describe-value';
	import { publishVersion } from '$lib/publishing/workflow-version';
	import { workflowSettingsOf } from '$lib/schema/frontend/workflow-settings';
	import { durationFrom } from '$lib/schema/workflow/durations';
	import type { Manifest } from '$lib/schema/workflow/workflow';

	interface Props {
		manifest: Manifest;
		// The version that is live, so the row can say which version the workflow is published as.
		liveVersion?: string;
		// Whether the settings are open in the panel.
		open: boolean;
		onEdit: () => void;
	}

	let { manifest, liveVersion, open, onEdit }: Props = $props();

	// The settings of the whole workflow in a line. A call is tried as many times as max_attempts says, the first try
	// included. The version is the one the workflow is published as, which is what the owner review shows too.
	const summary = $derived.by(() => {
		const settings = workflowSettingsOf(manifest);
		const callTimeout = describeDuration(durationFrom(Number(settings.callTimeout), 'seconds'));
		const tries = settings.attempts === '1' ? 'once' : `${settings.attempts} times`;
		const { version } = publishVersion(manifest, liveVersion);
		return `Run timeout ${describeDuration(manifest.executor.run_timeout)}. API Calls time out after ${callTimeout} and are tried ${tries}. Version ${version}.`;
	});
</script>

<div class={['workflow-settings-row', open && 'workflow-settings-row--open']}>
	<span class="icon-tile"><ModuleIcon name="workflow_settings" /></span>
	<div class="workflow-settings-row__text">
		<p class="govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-0">Workflow settings</p>
		<p class="govuk-body-s govuk-!-margin-bottom-0 secondary-text">{summary}</p>
	</div>
	<button
		type="button"
		class="govuk-link govuk-body-s govuk-!-margin-bottom-0 workflow-settings-row__edit"
		onclick={onEdit}
	>
		Edit<span class="govuk-visually-hidden"> workflow settings</span>
	</button>
</div>

<style>
	/* The row spans every column of the list's grid. */
	.workflow-settings-row {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		gap: 15px;
		padding: 15px 20px 15px 40px;
		border-top: 1px solid #b1b4b6;
		border-bottom: 1px solid #b1b4b6;
	}

	/* The same blue as a selected row, while the settings are open in the panel. */
	.workflow-settings-row--open {
		background-color: #e8f1f8;
	}

	.workflow-settings-row__text {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	/* Pushed to the far right of the row, where the steps below have their Edit links. */
	.workflow-settings-row__edit {
		margin-left: auto;
		align-self: flex-start;
	}
</style>
