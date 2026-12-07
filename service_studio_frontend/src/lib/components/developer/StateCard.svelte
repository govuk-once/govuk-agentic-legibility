<script lang="ts">
	import type { Snippet } from 'svelte';
	import StateReorderButtons from '$lib/components/graph/StateReorderButtons.svelte';
	import type { StateReorder } from '$lib/process-graph/process-graph-types';
	import { stateLabel } from '$lib/process-graph/state-rows';

	interface Props {
		stateId: string;
		// The step number. A decision has none, and is shown with a yellow diamond in its place.
		number?: number;
		title: string;
		tagLabel: string;
		// The colour name the GOV.UK tag modifier expects, so the tag gets the right treatment for its kind of state.
		tagColour: string;
		selected: boolean;
		// Tints the row of a state the list is mainly about, such as an API call in the developer view: green when it is
		// ready and yellow when it has a problem to fix, so the rows that need an edit stand out.
		tint?: 'ready' | 'needs-fix';
		// Whether the state's values can be changed in this list. If not, its link says Open, because it only shows them.
		editable: boolean;
		// Whether the state can move up or down, and the calls that move it.
		reorder: StateReorder;
		onSelect: (stateId: string) => void;
		onEdit: (stateId: string) => void;
		// The cells between the type and Edit, such as where the state leads or its technical detail. The list gives
		// them, so the same row serves each view of the steps and the list says which columns it has.
		children: Snippet;
	}

	let {
		stateId,
		number,
		title,
		tagLabel,
		tagColour,
		selected,
		tint,
		editable,
		reorder,
		onSelect,
		onEdit,
		children
	}: Props = $props();

	const label = $derived(stateLabel({ number, title }));

	let row: HTMLElement;

	// Scrolls the list so this row is at the top of it.
	export function scrollToTop() {
		row.scrollIntoView();
	}
</script>

<!-- One row of the list of steps. Each part of the row is a column of the grid of the list it sits in, so the
	columns line up from row to row. -->
<div
	bind:this={row}
	class={['state-card', tint && `state-card--${tint}`, selected && 'state-card--selected']}
	role="group"
	aria-label={label}
>
	<!-- The click target that highlights the state, here and on the graph. It lies over the whole row and is empty,
		so the title stays a real heading, which HTML does not allow inside a button. It never opens the card, which is
		what Edit does. The arrows and Edit sit above it. -->
	<button
		type="button"
		class="state-card__select-target"
		aria-label="Select {label}"
		onclick={() => onSelect(stateId)}
	></button>

	<div class="state-card__control">
		<StateReorderButtons
			{label}
			layout="stacked"
			canMoveUp={reorder.canMoveUp}
			canMoveDown={reorder.canMoveDown}
			onMoveUp={() => reorder.onMoveUp(stateId)}
			onMoveDown={() => reorder.onMoveDown(stateId)}
		/>
	</div>
	<span
		class="govuk-body-s govuk-!-margin-bottom-0 state-card__number secondary-text"
		aria-hidden="true"
	>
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
		<h3 class={['govuk-body govuk-!-margin-bottom-0', selected && 'govuk-!-font-weight-bold']}>
			{title}
		</h3>
	</div>
	<div>
		<strong class="govuk-tag govuk-tag--{tagColour}">{tagLabel}</strong>
	</div>
	{@render children()}
	<div class="state-card__control">
		<button
			type="button"
			class="govuk-link govuk-body-s govuk-!-margin-bottom-0"
			onclick={() => onEdit(stateId)}
		>
			{editable ? 'Edit' : 'Open'}
		</button>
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
		/* 40px on the left lines the arrows up with GOV.UK in the header and the journey name in the toolbar. */
		padding: 15px 20px 15px 40px;
		/* Keeps a row that is scrolled to clear of the toolbar that stays at the top of the list. */
		scroll-margin-top: 70px;
		background-color: #ffffff;
		border-bottom: 1px solid #b1b4b6;
		font-family: 'GDS Transport', arial, sans-serif;
	}

	/* A pale green for a state that is ready, and a pale yellow for one with a problem, so both stand out from the
		white rows and from the grey of the headings. */
	.state-card--ready {
		background-color: #f3f9f9;
	}

	.state-card--needs-fix {
		background-color: #fffdf2;
	}

	/* Comes after the tinted row, so a tinted row that is selected still shows it is selected. */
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

	.state-card__step {
		display: flex;
		flex-direction: column;
		gap: 5px;
		min-width: 0;
	}
</style>
