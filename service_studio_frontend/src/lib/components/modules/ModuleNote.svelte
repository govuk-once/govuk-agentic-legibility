<script lang="ts">
	import type { WorkingState } from '$lib/schema/frontend/working-process';
	import { moduleTileFor } from '$lib/modules/module-catalogue';

	/*
		A line on the card of a state saying which module it came from, and that deleting the state removes the whole
		module. A state that was not added with a module shows nothing.
	*/
	interface Props {
		currentState: WorkingState;
	}

	let { currentState }: Props = $props();

	const group = $derived(currentState.metadata?.group);
	const tile = $derived(typeof group === 'string' ? moduleTileFor(group) : undefined);
</script>

{#if tile}
	<p class="govuk-body govuk-!-margin-bottom-0">
		This state belongs to the {tile.label} module. Deleting it removes the whole module.
	</p>
{/if}
