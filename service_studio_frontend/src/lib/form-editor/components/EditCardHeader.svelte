<script lang="ts">
	import ModuleIcon from '$lib/modules/ModuleIcon.svelte';
	import { moduleTileFor } from '$lib/modules/module-catalogue';
	import type { WorkingState } from '$lib/schema/frontend/working-process';
	import { stateIcons, stateLabels } from '$lib/form-editor/state-labels';

	/*
		The top of an edit card: an icon in a grey square and the name of the kind of state beside it, such as Input or
		Decision. A state added with a module shows the module's icon, so the module is recognised from the menu, and
		any other state shows the icon of its basic shape. The label is always the kind of state and never the module's
		name, because every state of a module would otherwise share one label. The title is not shown, because the
		title field on the card already shows it.
	*/
	interface Props {
		currentState: WorkingState;
	}

	let { currentState }: Props = $props();

	const group = $derived(currentState.metadata?.group);
	const tile = $derived(typeof group === 'string' ? moduleTileFor(group) : undefined);
	const icon = $derived(tile?.key ?? stateIcons[currentState.state_type]);
</script>

<div class="edit-card-header">
	<!-- A kind of state with no basic shape, such as an API call, has no icon, so only its label is shown. -->
	{#if icon}
		<span class="edit-card-header__icon"><ModuleIcon name={icon} /></span>
	{/if}
	<!-- A medium heading is 24px on a large screen, so the label stands above the 19px field labels below it. -->
	<h2 class="govuk-heading-m govuk-!-margin-bottom-0">{stateLabels[currentState.state_type]}</h2>
</div>

<style>
	.edit-card-header {
		display: flex;
		align-items: center;
		gap: 15px;
	}

	/* The same grey square as a tile in the module menu, so the module or shape is recognised from the menu. It keeps
		its size when the label beside it wraps. */
	.edit-card-header__icon {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 44px;
		height: 44px;
		color: #3f484c;
		background-color: #f3f2f1;
	}
</style>
