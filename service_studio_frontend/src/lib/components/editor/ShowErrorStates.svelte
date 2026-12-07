<script lang="ts">
	/*
		The checkbox that shows the error routes on the graph. It is not used yet, because error states are outside the
		scope of the first version. To bring it back, add it to the toolbar in EditorPage, make showErrorStates there a
		state it can change, and tidy the graph when it changes because there are more or fewer boxes to place.
	*/
	interface Props {
		checked: boolean;
	}

	let { checked = $bindable() }: Props = $props();
</script>

<div class="govuk-checkboxes govuk-checkboxes--small">
	<div class="govuk-checkboxes__item">
		<input class="govuk-checkboxes__input" id="show-error-states" type="checkbox" bind:checked />
		<label class="govuk-label govuk-checkboxes__label" for="show-error-states">
			Show error states
		</label>
	</div>
</div>
