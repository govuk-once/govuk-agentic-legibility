<script lang="ts">
	import type { Snippet } from 'svelte';

	/*
		A section of a page after a review, such as the page shown once a form is published. The heading and a short
		explanation sit on the left with the content on the right, and the buttons sit in a bar along the bottom.
		Without a heading the content uses the full width.
	*/

	interface Props {
		// The heading and explanation for the left column. Without a heading the content takes the full width.
		heading?: string;
		hint?: string;
		// A short line under the explanation that says where things stand.
		status?: Snippet;
		children: Snippet;
		actions: Snippet;
	}

	let { heading, hint, status, children, actions }: Props = $props();
</script>

{#if heading}
	<div class="review-step govuk-grid-row">
		<div class="govuk-grid-column-one-third">
			<h2 class="govuk-heading-l govuk-!-margin-bottom-4">{heading}</h2>
			{#if hint}
				<p class="govuk-hint govuk-!-margin-bottom-4">{hint}</p>
			{/if}
			{@render status?.()}
		</div>
		<div class="govuk-grid-column-two-thirds">
			{@render children()}
		</div>
	</div>
{:else}
	<div class="review-step review-step--full-width">
		{@render children()}
	</div>
{/if}

<div class="review-step__actions">
	<div class="govuk-button-group govuk-!-margin-bottom-0">
		{@render actions()}
	</div>
</div>

<style>
	/* The grid row is pulled in by its own gutter, so the side padding is 25px to line the columns up at 40px. */
	.review-step {
		margin: 0;
		padding: 50px 25px;
	}

	/* The top margin pushes the bar to the bottom of the page's main area, which fills the window on a short page. */
	/* Without the grid row there is no gutter to make up, so the side padding is the full 40px. */
	.review-step--full-width {
		padding-inline: 40px;
	}

	.review-step__actions {
		margin-top: auto;
		padding: 20px 40px;
		background-color: #f3f2f1;
		border-top: 1px solid #b1b4b6;
	}

	/* A link for something that is not built yet is shown so the design is complete, but greyed out and not followed. */
	.review-step :global(.govuk-link[aria-disabled='true']),
	.review-step__actions :global(.govuk-link[aria-disabled='true']) {
		color: #505a5f;
		cursor: not-allowed;
	}

	@media (max-width: 640px) {
		.review-step {
			padding: 30px 0;
		}

		.review-step--full-width {
			padding-inline: 15px;
		}

		.review-step__actions {
			padding: 15px;
		}
	}
</style>
