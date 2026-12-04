<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import type { StepValueProblem } from '$lib/form-editor/step-values/step-values';

	/*
		The form inside a side panel, such as the panel of one developer step or of the workflow settings. It holds the
		fields, shows what must be put right beside each field, and has the button that saves them and a link that closes the
		panel without saving. Each panel gives its own fields and its own way of reading them.
	*/
	interface Props {
		// What the panel is about, read out with the buttons so a screen reader hears what they act on.
		title: string;
		// The words on the button. The step values page marks a step as checked, and the developer view applies the
		// changes, so each says what it does.
		submitLabel?: string;
		// Reads the fields when the button is pressed. It saves the step and gives no problems, or gives the problems
		// that stop it being saved.
		onmark: (fields: FormData) => StepValueProblem[];
		// Closes the panel without saving anything typed in it.
		oncancel: () => void;
		// The step's fields, given a way to find the problem with each field so it can be shown beside it.
		children: Snippet<[(field: string) => string | undefined]>;
	}

	let { title, submitLabel = 'Mark as checked', onmark, oncancel, children }: Props = $props();

	// The problems found when the button was last pressed, shown only after that.
	let problems = $state<StepValueProblem[]>([]);

	const problemFor = (field: string) => problems.find((problem) => problem.field === field)?.message;

	/**
	 * Reads the fields and shows any problems beside their fields. A panel is too small for a summary of the problems
	 * at its top as well, which would repeat the same words just above them, so focus moves to the first field with a
	 * problem instead, where a screen reader reads out its error.
	 */
	async function mark(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		event.preventDefault();
		problems = onmark(new FormData(event.currentTarget));
		if (problems.length === 0) return;
		// The error messages are only drawn once the problems are shown, so focus waits for that.
		await tick();
		document.getElementById(problems[0].field)?.focus();
	}
</script>

<!-- The fields of each panel use the field's name as their id. -->
<form novalidate onsubmit={mark}>
	<div class="step-values-form__fields">
		{@render children(problemFor)}
	</div>
	<div class="govuk-button-group govuk-!-margin-bottom-0">
		<button class="govuk-button" type="submit">
			{submitLabel}<span class="govuk-visually-hidden">: {title}</span>
		</button>
		<button class="govuk-link" type="button" onclick={oncancel}>
			Cancel<span class="govuk-visually-hidden">: {title}</span>
		</button>
	</div>
</form>

<style>
	/* The buttons sit below the fields with a line above them, as on an edit card. */
	.step-values-form__fields {
		margin-bottom: 20px;
		padding-bottom: 20px;
		border-bottom: 1px solid #b1b4b6;
	}
</style>
