<script lang="ts">
	import ModuleIcon, { type ModuleIconName } from '$lib/modules/ModuleIcon.svelte';

	/*
		The top of an edit card or a side panel: an icon in a grey square and a label beside it, such as Input for a
		state or Workflow settings for the settings of the whole workflow. A state's card works out both with
		stateHeading, so a state added with a module shows the module's icon and is always labelled with its kind.
	*/
	interface Props {
		// A kind of state with no basic shape, such as an API call, has no icon, so only its label is shown.
		icon?: ModuleIconName;
		label: string;
	}

	let { icon, label }: Props = $props();
</script>

<div class="edit-card-header">
	{#if icon}
		<span class="icon-tile"><ModuleIcon name={icon} /></span>
	{/if}
	<!-- A medium heading is 24px on a large screen, so the label stands above the 19px field labels below it. -->
	<h2 class="govuk-heading-m govuk-!-margin-bottom-0">{label}</h2>
</div>

<style>
	.edit-card-header {
		display: flex;
		align-items: center;
		gap: 15px;
	}
</style>
