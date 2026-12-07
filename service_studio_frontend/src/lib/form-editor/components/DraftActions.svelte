<script lang="ts">
	import SaveDraftButton from '$lib/form-editor/components/SaveDraftButton.svelte';

	/*
		The buttons at the end of the problems bar, which save the draft and send it to owner review.
	*/

	interface Props {
		// Whether the draft has any errors or warnings, which stop it being sent.
		hasProblems: boolean;
		onSave: () => Promise<boolean>;
		// Sends the draft to owner review. Says whether it went, because the draft is saved first and the browser may
		// refuse to store it.
		onSend: () => Promise<boolean>;
	}

	let { hasProblems, onSave, onSend }: Props = $props();

	// Whether Send was pressed while there were problems. The message by the button shows only while that is so, and
	// goes once the problems are fixed.
	let sendRefused = $state(false);

	// Whether the draft could not be sent because the browser would not store it.
	let sendFailed = $state(false);

	/**
	 * Sends the draft to owner review when it has no errors and no warnings, because it must be finished before its
	 * owner reviews it. Otherwise a message by the button points to the problems bar instead.
	 */
	async function send() {
		sendRefused = hasProblems;
		if (!sendRefused) sendFailed = !(await onSend());
	}
</script>

{#if sendRefused && hasProblems}
	<p class="govuk-error-message govuk-!-font-size-16 govuk-!-margin-bottom-0" role="alert">
		Fix the errors and warnings in problems before sending
	</p>
{/if}
{#if sendFailed}
	<p class="govuk-error-message govuk-!-font-size-16 govuk-!-margin-bottom-0" role="alert">
		The draft could not be saved in this browser, so it was not sent
	</p>
{/if}
<!-- A draft can be saved with errors and warnings, because it is a way to stop part way through or to ask for help
	before it is finished. -->
<SaveDraftButton {onSave} />
<button class="govuk-button govuk-!-margin-bottom-0" type="button" onclick={send}>
	Send to review
</button>
