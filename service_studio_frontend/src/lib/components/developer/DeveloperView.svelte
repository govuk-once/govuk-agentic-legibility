<script lang="ts">
	import FlexBanner from '$lib/components/developer/FlexBanner.svelte';
	import WorkflowSettingsRow from '$lib/components/developer/WorkflowSettingsRow.svelte';
	import ViewToggle, { type EditorView } from '$lib/components/editor/ViewToggle.svelte';
	import { developerStateTypes, isEditableInDeveloperView } from '$lib/editor/state-access';
	import { answerKindLabels, stateLabels, stateTagColours } from '$lib/editor/state-labels';
	import { stepValuesSummary } from '$lib/editor/step-values/step-values';
	import StateCard from '$lib/components/developer/StateCard.svelte';
	import type { ListedProblem, ProblemPlace } from '$lib/process-graph/problem-list';
	import type { StateReorder } from '$lib/process-graph/process-graph-types';
	import type { StateRow } from '$lib/process-graph/state-rows';
	import type { WorkingProcess, WorkingState } from '$lib/schema/frontend/working-process';
	import type { Manifest } from '$lib/schema/workflow/workflow';

	/*
		The developer view lists the steps of the graph, which move up and down in the same way as on the graph. Each row
		says what the step does technically. The steps a developer sets up are tinted green when ready and yellow when
		they need a fix, and the others can still be opened.
	*/

	interface Props {
		process: WorkingProcess;
		manifest: Manifest;
		// The version that is live, so the settings row can say which version the workflow is published as.
		liveVersion?: string;
		// The steps that are shown on the graph, in the same order.
		rows: StateRow[];
		problems: ListedProblem[];
		placeOf: (code: string) => ProblemPlace;
		view: EditorView;
		selectedStateId: string | null;
		// Highlights a step, and opens its card.
		onSelect: (stateId: string) => void;
		onEdit: (stateId: string) => void;
		// Whether a step can move up or down, and the calls that move it.
		reorderFor: (stateId: string) => StateReorder;
		// Whether the workflow settings are open in the panel, and the call that opens them.
		settingsOpen: boolean;
		onEditSettings: () => void;
	}

	let {
		process,
		manifest,
		liveVersion,
		rows,
		problems,
		placeOf,
		view = $bindable(),
		selectedStateId,
		onSelect,
		onEdit,
		reorderFor,
		settingsOpen,
		onEditSettings
	}: Props = $props();

	// The states with at least one error or warning, so the steps that still need an edit are tinted.
	const statesWithProblems = $derived(
		new Set(problems.flatMap(({ problem }) => (problem.state ? [problem.state] : [])))
	);

	// The row of each step, by the step's code.
	const stateCards: Record<string, StateCard | undefined> = $state({});

	// Scrolls the list to a step. A step hidden with the error states has no row, so the list stays where it is.
	export function goToState(code: string) {
		stateCards[code]?.scrollToTop();
	}

	/**
	 * Says in a few words what a state does technically. A developer step shows its main values as the schema holds
	 * them, an input the kind of answer it takes, and a decision how many routes leave it.
	 */
	function technicalDetail(state: WorkingState): string {
		if (state.state_type === 'input') return answerKindLabels[state.schema.kind];
		if (state.state_type === 'choice') return `${state.rules.length + 1} routes`;
		return stepValuesSummary(state);
	}
</script>

<div class="developer-view">
	<div class="developer-view__toolbar">
		<ViewToggle bind:view />
		<FlexBanner {rows} {problems} {placeOf} onOpen={onEdit} />
	</div>

	<WorkflowSettingsRow {manifest} {liveVersion} open={settingsOpen} onEdit={onEditSettings} />

	<!-- The headings name the columns for a sighted person. Each row is named in full to a screen reader, so the
		headings are hidden from it. -->
	<div class="developer-view__headings" aria-hidden="true">
		<span></span>
		<span class="govuk-body-s govuk-!-margin-bottom-0">No.</span>
		<span class="govuk-body-s govuk-!-margin-bottom-0">Step</span>
		<span class="govuk-body-s govuk-!-margin-bottom-0">Type</span>
		<span class="govuk-body-s govuk-!-margin-bottom-0">Technical detail</span>
		<span></span>
	</div>

	{#each rows as row (row.stateId)}
		{@const state = process.states[row.stateId]}
		{@const isDeveloperStep = developerStateTypes.includes(state.state_type)}
		<StateCard
			bind:this={stateCards[row.stateId]}
			stateId={row.stateId}
			number={row.number}
			title={row.title}
			tagLabel={stateLabels[row.stateType]}
			tagColour={stateTagColours[row.stateType]}
			selected={row.stateId === selectedStateId}
			tint={isDeveloperStep
				? statesWithProblems.has(row.stateId)
					? 'needs-fix'
					: 'ready'
				: undefined}
			editable={isEditableInDeveloperView(state)}
			reorder={reorderFor(row.stateId)}
			{onSelect}
			{onEdit}
		>
			<p
				class={[
					'govuk-body govuk-!-margin-bottom-0 developer-view__cell',
					isDeveloperStep ? 'schema-value' : 'secondary-text'
				]}
			>
				{technicalDetail(state)}
			</p>
		</StateCard>
	{/each}
</div>

<style>
	/* The list takes the width the graph had, and scrolls on its own. It is a grid whose columns are the arrows, the
		number, the step, the type, the technical detail and Edit. Each row takes these columns from it, so the columns
		line up. The type column is wider than its longest tag, which leaves a gap before the technical detail, and the
		step column takes two parts of the space left to the three parts the technical detail takes. The panel beside it
		is wide, so on a smaller screen the step and its technical detail keep a readable width and the list scrolls
		sideways instead of squeezing them over each other. */
	.developer-view {
		flex: 1 1 auto;
		min-width: 0;
		overflow: auto;
		display: grid;
		grid-template-columns: auto auto minmax(150px, 2fr) 150px minmax(150px, 3fr) auto;
		align-content: start;
		column-gap: 15px;
		/* Room below the last row, so it can be scrolled clear of the open list of problems. */
		padding-bottom: 200px;
	}

	/* The toggle stays at the top while the list scrolls under it, so the graph is always one click away. It is drawn
		above the rows, which are positioned so their arrows sit over their click targets. The row stretches the Flex
		banner to the height of the toggle, and its right padding matches the rows below, so the banner ends level with
		their Edit links. */
	.developer-view__toolbar {
		position: sticky;
		top: 0;
		z-index: 2;
		grid-column: 1 / -1;
		display: flex;
		align-items: stretch;
		gap: 15px;
		padding: 15px 20px 15px 40px;
		background-color: #ffffff;
	}

	.developer-view__headings {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		padding: 10px 20px 10px 40px;
		background-color: #f3f2f1;
		border-bottom: 1px solid #b1b4b6;
	}

	/* A cell of a row that holds text of any length, which wraps inside its column rather than widening it. */
	.developer-view__cell {
		display: flex;
		flex-direction: column;
		gap: 5px;
		min-width: 0;
	}
</style>
