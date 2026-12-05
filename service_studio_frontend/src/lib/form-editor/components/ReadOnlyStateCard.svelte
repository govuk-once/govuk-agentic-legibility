<script lang="ts">
	import type { Snippet } from 'svelte';
	import EditCardHeader from '$lib/form-editor/components/EditCardHeader.svelte';
	import { stateHeading } from '$lib/form-editor/state-labels';
	import type { WorkingState } from '$lib/schema/frontend/working-process';

	interface Props {
		// The state shown, so the card can say what kind of state it is.
		currentState: WorkingState;
		title: string;
		onClose: () => void;
		// What the card says about the state, under its title.
		children: Snippet;
	}

	let { currentState, title, onClose, children }: Props = $props();
</script>

<!-- A card for a state that cannot be changed in the view it is opened from. A developer step opened in the graph or
	the list is set up in developer view, and an input, a message or a decision opened in developer view is edited in
	the graph or the list, so the card only names the state and shows what the view passes in. -->
<div class="read-only-state-card" role="group" aria-label="{title}, read only">
	<div class="read-only-state-card__header">
		<EditCardHeader {...stateHeading(currentState)} />
		<button type="button" class="govuk-link govuk-body-s govuk-!-margin-bottom-0" onclick={onClose}>Close</button>
	</div>

	<div class="read-only-state-card__body">
		<!-- The title is shown in the body here, because this card has no title field that would show it. -->
		<p class="govuk-body govuk-!-margin-bottom-0">{title}</p>
		{@render children()}
	</div>
</div>

<style>
	.read-only-state-card {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
		background-color: #ffffff;
		font-family: 'GDS Transport', arial, sans-serif;
	}

	.read-only-state-card__header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		/* No padding below, because the body under it starts with its own. */
		padding: 15px 15px 0;
	}

	.read-only-state-card__body {
		flex: 1 1 auto;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 15px;
		padding: 15px;
	}
</style>
