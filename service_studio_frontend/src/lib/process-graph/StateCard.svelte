<script lang="ts">
	import StateReorderButtons from '$lib/process-graph/StateReorderButtons.svelte';

	interface Props {
		stateId: string;
		// The step number. A decision has none, and is shown with a yellow diamond in its place.
		number?: number;
		title: string;
		// A line of words under the title. Left out when the state has none.
		description?: string;
		tagLabel: string;
		// The colour name the GOV.UK tag modifier expects, so the tag gets the right treatment for its kind of state.
		tagColour: string;
		// Where the state leads, one line for each way out.
		goesTo: string[];
		selected: boolean;
		canMoveUp: boolean;
		canMoveDown: boolean;
		onSelect: (stateId: string) => void;
		// The edit and move actions are drawn on every row. A page that cannot do one gives no call for it, and
		// choosing it does nothing.
		onEdit?: (stateId: string) => void;
		onMoveUp?: (stateId: string) => void;
		onMoveDown?: (stateId: string) => void;
	}

	let {
		stateId,
		number,
		title,
		description,
		tagLabel,
		tagColour,
		goesTo,
		selected,
		canMoveUp,
		canMoveDown,
		onSelect,
		onEdit,
		onMoveUp,
		onMoveDown
	}: Props = $props();

	// How the row is named to a screen reader, such as "step 3: Your name" or "decision: Repeat question".
	const label = $derived(number === undefined ? `decision: ${title}` : `step ${number}: ${title}`);
</script>

<!-- One row of the list of steps. Each part of the row is a column of the grid of the list it sits in, so the
	columns line up from row to row. -->
<div class:state-card--selected={selected} class="state-card" role="group" aria-label={label}>
	<!-- The click target that highlights the state, here and on the graph. It lies over the whole row and is empty,
		so the title stays a real heading, which HTML does not allow inside a button. It never opens the card, which is
		what Edit does. The arrows and Edit sit above it. -->
	<button type="button" class="state-card__select-target" aria-label="Select {label}" onclick={() => onSelect(stateId)}></button>

	<div class="state-card__control">
		<StateReorderButtons
			{label}
			{canMoveUp}
			{canMoveDown}
			onMoveUp={() => onMoveUp?.(stateId)}
			onMoveDown={() => onMoveDown?.(stateId)}
		/>
	</div>
	<span class="govuk-body-s govuk-!-margin-bottom-0 state-card__number secondary-text" aria-hidden="true">
		{#if number === undefined}
			<svg width="14" height="14" viewBox="0 0 22 22" aria-hidden="true">
				<path d="M11 1.5L20.5 11L11 20.5L1.5 11Z" fill="#ffdd00" />
			</svg>
		{:else}
			{number}
		{/if}
	</span>
	<div class="state-card__step">
		<!-- The title is bold only while the row is selected, so the selected row stands out from the rest. -->
		<h3 class={['govuk-body govuk-!-margin-bottom-0', selected && 'govuk-!-font-weight-bold']}>{title}</h3>
		{#if description}
			<p class="govuk-body-s govuk-!-margin-bottom-0 secondary-text">{description}</p>
		{/if}
	</div>
	<div>
		<strong class="govuk-tag govuk-tag--{tagColour}">{tagLabel}</strong>
	</div>
	<div class="state-card__goes-to">
		{#each goesTo as line, index (index)}
			<p class="govuk-body govuk-!-margin-bottom-0">{line}</p>
		{/each}
	</div>
	<div class="state-card__control">
		<button type="button" class="govuk-link govuk-body-s govuk-!-margin-bottom-0" onclick={() => onEdit?.(stateId)}>Edit</button>
	</div>
</div>

<style>
	/* The row spans every column of the list's grid and takes its columns from it, so the list says how wide each
		column is and every row lines up. */
	.state-card {
		position: relative;
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: start;
		/* 40px on the left lines the arrows up with GOV.UK in the header and the form name in the toolbar. */
		padding: 15px 20px 15px 40px;
		background-color: #ffffff;
		border-bottom: 1px solid #b1b4b6;
		font-family: 'GDS Transport', arial, sans-serif;
	}

	.state-card--selected {
		background-color: #e8f1f8;
	}

	.state-card__select-target {
		position: absolute;
		inset: 0;
		background: none;
		border: 0;
		padding: 0;
		margin: 0;
		cursor: pointer;
	}

	/* Positioned so the arrows and Edit are drawn above the click target that covers the row. */
	.state-card__control {
		position: relative;
	}

	/* The number, or a decision's diamond, sits in a square that turns blue with the row's selection, as the squares
		on the rail do. */
	.state-card__number {
		display: flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 24px;
		height: 24px;
		border: 1px solid #b1b4b6;
	}

	.state-card--selected .state-card__number {
		border-color: #1d70b8;
		background-color: #1d70b8;
		color: #ffffff;
	}

	.state-card__step,
	.state-card__goes-to {
		display: flex;
		flex-direction: column;
		gap: 5px;
		min-width: 0;
	}
</style>
