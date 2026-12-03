<script lang="ts">
	import EditCardHeader from '$lib/form-editor/components/EditCardHeader.svelte';
	import { stateHeading } from '$lib/form-editor/state-labels';
	import type { WorkingState } from '$lib/schema/frontend/working-process';

	interface Props {
		// The state shown, so the card can say what kind of state it is.
		currentState: WorkingState;
		title: string;
		onClose: () => void;
	}

	let { currentState, title, onClose }: Props = $props();
</script>

<!-- A state that a developer sets up cannot be changed in the graph or the list, so its card only names it and says
	where it is set up. Its values are shown in developer view. -->
<div class="developer-state-card" role="group" aria-label="{title}, set up by a developer">
	<div class="developer-state-card__header">
		<EditCardHeader {...stateHeading(currentState)} />
		<button type="button" class="govuk-link govuk-body-s govuk-!-margin-bottom-0" onclick={onClose}>Close</button>
	</div>

	<div class="developer-state-card__body">
		<!-- The title is shown in the body here, because this card has no title field that would show it. -->
		<p class="govuk-body govuk-!-margin-bottom-0">{title}</p>
		<div class="govuk-inset-text govuk-!-margin-top-0 govuk-!-margin-bottom-0">
			This step is configured in developer view.
		</div>
	</div>
</div>

<style>
	.developer-state-card {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
		background-color: #ffffff;
		font-family: 'GDS Transport', arial, sans-serif;
	}

	.developer-state-card__header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		/* No padding below, because the body under it starts with its own. */
		padding: 15px 15px 0;
	}

	.developer-state-card__body {
		flex: 1 1 auto;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 15px;
		padding: 15px;
	}
</style>
