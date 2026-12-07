<script lang="ts">
	import type { FlexEndpoint } from '$lib/form-editor/flex-connections';
	import { placeholderEndpoints } from '$lib/form-editor/placeholder-endpoints';

	/*
		The Flex endpoints an API call step can be connected to, each with a Select button. It shows the example
		endpoints until the real Flex list is connected.
	*/
	interface Props {
		// The endpoint already chosen, one of the listed endpoints, which is marked as selected in place of its button.
		selected?: FlexEndpoint;
		onSelect: (endpoint: FlexEndpoint) => void;
	}

	let { selected, onSelect }: Props = $props();
</script>

<ul class="govuk-list govuk-!-margin-bottom-0 endpoint-list" aria-label="Endpoints">
	{#each placeholderEndpoints as endpoint (`${endpoint.method} ${endpoint.url}`)}
		{@const isSelected = selected === endpoint}
		<li class="endpoint-list__row" class:endpoint-list__row--selected={isSelected}>
			<span class="schema-value govuk-!-font-weight-bold endpoint-list__method">
				{endpoint.method}
			</span>
			<div class="endpoint-list__details">
				<span class="schema-value govuk-!-font-weight-bold govuk-!-display-block">
					{endpoint.url}
				</span>
				<span class="govuk-body govuk-!-display-block govuk-!-margin-bottom-0 secondary-text">
					{endpoint.description} · {endpoint.service}{endpoint.deprecated ? ' · deprecated' : ''}
				</span>
			</div>
			{#if isSelected}
				<span class="govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-0">Selected</span>
			{:else}
				<button
					class="govuk-button govuk-button--secondary govuk-!-margin-bottom-0"
					type="button"
					onclick={() => onSelect(endpoint)}
				>
					Select<span class="govuk-visually-hidden"> {endpoint.method} {endpoint.url}</span>
				</button>
			{/if}
		</li>
	{/each}
</ul>

<style>
	/* The rows sit inside one grey outline and are set apart by lighter lines, as in the design. */
	.endpoint-list {
		border: 1px solid #b1b4b6;
	}

	.endpoint-list__row {
		display: flex;
		align-items: center;
		gap: 15px;
		margin: 0;
		padding: 10px 15px;
	}

	.endpoint-list__row + .endpoint-list__row {
		border-top: 1px solid #e1e3e4;
	}

	/* The chosen row is filled with the pale green of the Flex panels, so it reads as the one connected. */
	.endpoint-list__row--selected {
		background-color: #eaf6f5;
	}

	/* The method keeps the same width on every row, so the urls start in one line down the list. It is green, as
		in the design. */
	.endpoint-list__method {
		flex-shrink: 0;
		width: 70px;
		color: #00703c;
	}

	.endpoint-list__details {
		flex-grow: 1;
		min-width: 0;
	}
</style>
