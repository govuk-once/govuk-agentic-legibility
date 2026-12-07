<script lang="ts">
	import type { StateRow } from '$lib/process-graph/state-rows';

	interface Props {
		// The numbered steps and the decisions, in the same order as the graph.
		rows: StateRow[];
		// The state highlighted on the graph, which is shown blue here too.
		selectedStateId: string | null;
		// Called with the code of the state whose square was chosen.
		onChoose: (stateId: string) => void;
		// Whether a card is open beside the rail, and the calls that close it and open it.
		cardOpen: boolean;
		onCloseCard: () => void;
		onOpenCard: () => void;
	}

	let { rows, selectedStateId, onChoose, cardOpen, onCloseCard, onOpenCard }: Props = $props();
</script>

<!-- A square for each step down the side of the graph, so any step is one click away however far the graph is
	scrolled or zoomed. A decision has a yellow diamond in place of a number, as it has no number on the graph. -->
<nav class="step-rail" aria-label="Steps on the graph">
	<!-- The arrow at the top closes the card while one is open, and opens one while none is. The arrow points to
		the card it closes, and down to the steps when there is no card. -->
	<button
		class="step-rail__square step-rail__arrow"
		type="button"
		aria-label={cardOpen ? 'Close the card' : 'Open the card'}
		onclick={cardOpen ? onCloseCard : onOpenCard}
	>
		<svg
			class:step-rail__arrow-down={!cardOpen}
			width="12"
			height="12"
			viewBox="0 0 12 12"
			aria-hidden="true"
		>
			<path
				d="M7.5 2.5L4 6L7.5 9.5"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
	</button>

	<ol class="step-rail__list">
		{#each rows as row (row.stateId)}
			<li>
				<button
					class="step-rail__square"
					type="button"
					aria-current={row.stateId === selectedStateId ? 'step' : undefined}
					aria-label={row.number === undefined
						? `Decision: ${row.title}`
						: `Step ${row.number}: ${row.title}`}
					onclick={() => onChoose(row.stateId)}
				>
					{#if row.number === undefined}
						<svg width="18" height="18" viewBox="0 0 22 22" aria-hidden="true">
							<path d="M11 1.5L20.5 11L11 20.5L1.5 11Z" fill="#ffdd00" />
						</svg>
					{:else}
						{row.number}
					{/if}
				</button>
			</li>
		{/each}
	</ol>
</nav>

<style>
	/* The rail keeps its width and scrolls on its own when there are more squares than fit, so a long journey
		does not push the rest of the editor down. */
	.step-rail {
		flex: 0 0 56px;
		box-sizing: border-box;
		overflow-y: auto;
		background-color: #ffffff;
		border-left: 1px solid #b1b4b6;
	}

	.step-rail__list {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 5px;
		margin: 0;
		padding: 5px 0 10px;
		list-style: none;
	}

	.step-rail__arrow {
		margin: 10px auto 0;
	}

	.step-rail__arrow-down {
		transform: rotate(-90deg);
	}

	.step-rail__square {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 1px solid #b1b4b6;
		background-color: #ffffff;
		color: #505a5f;
		font-family: inherit;
		font-size: 1rem;
		line-height: 1;
		cursor: pointer;
	}

	/* Pointing at a square and the square of the highlighted state are both blue, so the person can see which
		state a click will choose and which one is chosen. */
	.step-rail__square:hover,
	.step-rail__square[aria-current='step'] {
		border-color: #1d70b8;
		background-color: #1d70b8;
		color: #ffffff;
	}

	.step-rail__square[aria-current='step'] {
		font-weight: 700;
	}

	/* The GOV.UK focus colour, so a person using the keyboard can see which square they are on. */
	.step-rail__square:focus-visible {
		outline: 3px solid #ffdd00;
		outline-offset: 0;
		border-color: #0b0c0c;
	}

	/* On a narrow screen the editor is stacked, so the rail runs across under the panel and scrolls sideways. */
	@media (max-width: 900px) {
		.step-rail {
			flex-basis: auto;
			overflow-x: auto;
			overflow-y: hidden;
			border-left: 0;
			border-top: 1px solid #b1b4b6;
		}

		.step-rail__list {
			flex-direction: row;
			padding: 10px;
		}
	}
</style>
