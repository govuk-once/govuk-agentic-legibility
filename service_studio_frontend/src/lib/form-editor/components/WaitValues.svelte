<script lang="ts">
	import type { WorkingState, WorkingWait } from '$lib/schema/frontend/working-process';
	import {
		typedDurationInWords,
		waitDurationExamples,
		waitDurationField,
		waitDurationText,
		waitWithDuration
	} from '$lib/form-editor/step-values/wait-values';
	import FieldError from '$lib/form-editor/components/FieldError.svelte';
	import StepValuesForm from '$lib/form-editor/components/StepValuesForm.svelte';

	/*
		The panel of a wait step. A wait has one value, how long it waits.
	*/
	interface Props {
		title: string;
		state: WorkingWait;
		// The names the journey saves values under, so a wait set from a saved value is checked against them.
		saved: Set<string>;
		// The words on the button, which the developer view changes to say it applies the changes.
		submitLabel?: string;
		// Saves the step with its checked duration and marks it as checked.
		onchecked: (state: WorkingState) => void;
		// Closes the panel without saving.
		oncancel: () => void;
	}

	let { title, state, saved, submitLabel, onchecked, oncancel }: Props = $props();

	// The duration as it is typed, so the line beside it can say in words how long that is.
	let duration = $derived(waitDurationText(state));

	/**
	 * Reads the typed duration into the wait and saves it when it is a duration or the name of a value the journey
	 * saves.
	 */
	function mark(fields: FormData) {
		const result = waitWithDuration(state, String(fields.get('duration') ?? ''), saved);
		if (!result.ok) return result.problems;
		onchecked(result.state);
		return [];
	}
</script>

<StepValuesForm {title} {submitLabel} onmark={mark} {oncancel}>
	{#snippet children(problemFor)}
		{@const problem = problemFor(waitDurationField)}
		{@const inWords = typedDurationInWords(duration)}
		<div class="govuk-form-group" class:govuk-form-group--error={problem}>
			<label class="govuk-label govuk-label--s" for={waitDurationField}>Duration</label>
			<div class="govuk-hint" id="wait-duration-hint">Use the name of a saved value such as wait_time to set it from an earlier answer.</div>
			<FieldError field={waitDurationField} message={problem} />
			<div class="wait-values__row">
				<input
					class="govuk-input govuk-input--width-10 schema-value"
					class:govuk-input--error={problem}
					id={waitDurationField}
					name="duration"
					type="text"
					spellcheck="false"
					aria-describedby="wait-duration-hint wait-duration-in-words{problem ? ` ${waitDurationField}-error` : ''}"
					value={duration}
					oninput={(event) => (duration = event.currentTarget.value)}
				/>
				<!-- Read out with the field, and updated as the duration is typed. -->
				<span class="govuk-hint govuk-!-margin-bottom-0" id="wait-duration-in-words" aria-live="polite">{inWords ?? ''}</span>
			</div>
		</div>

		<!-- Each example fills in the field, so a common duration does not have to be typed. -->
		<div class="wait-values__row govuk-!-margin-bottom-6">
			<span class="govuk-body govuk-!-margin-bottom-0">Examples</span>
			{#each waitDurationExamples as example (example)}
				<button
					class="govuk-button govuk-button--secondary govuk-!-margin-bottom-0 schema-value"
					type="button"
					onclick={() => (duration = example)}
				>
					<span class="govuk-visually-hidden">Use</span>
					{example}
				</button>
			{/each}
		</div>

		<div class="govuk-inset-text govuk-inset-text--orange govuk-!-margin-top-0 govuk-!-margin-bottom-0">
			A wait step accepts values such as PT3M (three minutes). Change it to what you need.
		</div>
	{/snippet}
</StepValuesForm>

<style>
	/* Things that belong together sit side by side, and wrap on a narrow screen. */
	.wait-values__row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 15px;
	}
</style>
