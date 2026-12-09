<script lang="ts">
	import type { ListedProblem, ProblemPlace } from '$lib/process-graph/problem-list';
	import type { StateRow } from '$lib/process-graph/state-rows';

	/*
		Says how many API Call steps still need connecting to Flex and opens the first of them. It is yellow while any
		need connecting and green once every one is, in the same colours as the developer rows, and a process with no API
		Calls has no banner.
	*/

	interface Props {
		// The steps of the process in journey order.
		rows: StateRow[];
		problems: ListedProblem[];
		// The words of the link to a step, the same as the problems bar uses.
		placeOf: (code: string) => ProblemPlace;
		onOpen: (stateId: string) => void;
	}

	let { rows, problems, placeOf, onOpen }: Props = $props();

	// Not connected is the same warning the problems bar shows, so the banner and the bar always agree.
	const apiCallRows = $derived(rows.filter((row) => row.stateType === 'api_call'));
	const unconnectedRows = $derived(
		apiCallRows.filter((row) =>
			problems.some(
				({ problem }) => problem.kind === 'not_connected' && problem.state === row.stateId
			)
		)
	);
	const firstUnconnected = $derived(unconnectedRows.at(0));
</script>

{#if apiCallRows.length > 0}
	<div class={['flex-banner', firstUnconnected ? 'flex-banner--needs-fix' : 'flex-banner--ready']}>
		<span class="flex-connection-panel__mark" aria-hidden="true"></span>
		<p class="govuk-body-s govuk-!-margin-bottom-0">
			{#if firstUnconnected}
				{unconnectedRows.length} unconnected Flex {unconnectedRows.length === 1
					? 'endpoint'
					: 'endpoints'}
			{:else}
				All endpoints connected to Flex
			{/if}
		</p>
		{#if firstUnconnected}
			<button
				type="button"
				class="govuk-link govuk-body-s govuk-!-margin-bottom-0 flex-banner__link"
				onclick={() => onOpen(firstUnconnected.stateId)}
			>
				{placeOf(firstUnconnected.stateId).linkText}
			</button>
		{/if}
	</div>
{/if}

<style>
	/* The banner takes the rest of the row it sits in. */
	.flex-banner {
		flex: 1 1 auto;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 15px;
	}

	/* The same pale yellow and pale green as the developer rows that need a fix and those that are ready. */
	.flex-banner--needs-fix {
		background-color: #fffdf2;
	}

	/* The square is orange while a call still needs connecting, so it does not read as connected. */
	.flex-banner--needs-fix .flex-connection-panel__mark {
		background-color: #f7996a;
	}

	.flex-banner--ready {
		background-color: #f3f9f9;
	}

	/* The link is pushed to the right of the banner. */
	.flex-banner__link {
		margin-left: auto;
		white-space: nowrap;
	}
</style>
