<script lang="ts">
	import type { ContextItem } from '$lib/components/edit-cards/context';
	import ProcessCanvas from '$lib/components/graph/ProcessCanvas.svelte';
	import StepRail from '$lib/components/editor/StepRail.svelte';
	import type { DraftSet } from '$lib/process-graph/drafts';
	import type {
		ArrangementMemory,
		DeletedElements,
		NodePositions,
		StateReorder
	} from '$lib/process-graph/process-graph-types';
	import { problemMarks, problemPlace, type ListedProblem } from '$lib/process-graph/problem-list';
	import { processToGraph, visibleGraph } from '$lib/process-graph/process-to-graph';
	import { stateRows, targetOptions } from '$lib/process-graph/state-rows';
	import { applyStateEdit } from '$lib/schema/frontend/edit-journey';
	import { replaceState } from '$lib/schema/frontend/edit-state';
	import {
		canMoveEarlier,
		canMoveLater,
		moveEarlier,
		moveLater
	} from '$lib/schema/frontend/move-state';
	import { deleteFromJourney } from '$lib/schema/frontend/remove-state';
	import { savedNames } from '$lib/schema/frontend/saved-names';
	import type { WorkingProcess, WorkingState } from '$lib/schema/frontend/working-process';
	import { sampleHints } from '$lib/hints/sample-hints';
	import ModuleMenu from '$lib/components/modules/ModuleMenu.svelte';
	import { moduleCategories } from '$lib/modules/module-catalogue';
	import { withRoutesForNewOptions } from '$lib/modules/option-routes';
	import { paletteTools } from '$lib/editor/palette-tools';
	import { developerStateTypes } from '$lib/editor/state-access';
	import { stateOutlineColours } from '$lib/editor/state-labels';
	import { statesRemovedWith, stepBlock } from '$lib/editor/step-blocks';
	import type { Manifest } from '$lib/schema/workflow/workflow';
	import DeveloperView from '$lib/components/developer/DeveloperView.svelte';
	import WorkflowSettingsPanel from '$lib/components/developer/WorkflowSettingsPanel.svelte';
	import StatePanel from '$lib/components/editor/StatePanel.svelte';
	import ViewToggle, { type EditorView } from '$lib/components/editor/ViewToggle.svelte';

	interface Props {
		process: WorkingProcess;
		// Every process of the workflow, because another process may pass values into the one being edited.
		processes: Record<string, WorkingProcess>;
		// The manifest, for the settings of the whole workflow that the developer view shows, and the call
		// that hands back a changed copy of it.
		manifest: Manifest;
		// The version that is live, which a version set in the workflow settings must be higher than.
		liveVersion?: string;
		onChangeManifest: (manifest: Manifest) => void;
		// Shows the error routes and the states that only they lead to.
		showErrorStates: boolean;
		// Draws the sample best practice hints on the graph.
		showHints: boolean;
		// Shows the module menu across the top. The page holds it, so the menu stays open or closed when this
		// component is shown afresh.
		showModules: boolean;
		// Whether the graph or the developer view is shown. The page holds it for the same reason as the module menu,
		// and hides the Add module button while the developer view is shown.
		view: EditorView;
		// Where the person has dragged boxes to, and the call that records a drag. The page holds them, so they last
		// when this component is shown afresh, such as for another process.
		positions: NodePositions;
		onMoveNodes: (moved: NodePositions) => void;
		// How many times the graph has been arranged again, and the call that arranges it again.
		layoutRound: number;
		onRearrange: () => void;
		// Where every box was last placed. The page holds it, so the graph looks the same after another process or the
		// developer view has been shown.
		arrangementMemory: ArrangementMemory;
		// The shapes placed from the palette that are not in the process yet, and the call that records a change to
		// them. The page holds them for the same reason as the positions.
		drafts: DraftSet;
		onChangeDrafts: (drafts: DraftSet) => void;
		// Called with the whole process after it is changed, so the page can keep the new copy.
		onChangeProcess: (process: WorkingProcess) => void;
		// Called with the id of the process an invoke box runs, when the box is chosen on the graph.
		onOpenProcess: (processId: string) => void;
		// The context added for the agent, by the code of the step it was added to, and the call that records a
		// change to the context of one step. The page holds it for the same reason as the positions.
		stepContext: Record<string, ContextItem[]>;
		onChangeStepContext: (code: string, items: ContextItem[]) => void;
		// The problems with this process, to mark on the graph and in the developer view.
		problems: ListedProblem[];
	}

	let {
		process,
		processes,
		manifest,
		liveVersion,
		onChangeManifest,
		showErrorStates,
		showHints,
		showModules,
		view = $bindable(),
		positions,
		onMoveNodes,
		layoutRound,
		onRearrange,
		arrangementMemory,
		drafts,
		onChangeDrafts,
		onChangeProcess,
		onOpenProcess,
		stepContext,
		onChangeStepContext,
		problems
	}: Props = $props();

	// The graph is built once here and shared, so the canvas and the developer view always show the same titles and
	// numbers.
	const graph = $derived(processToGraph(process));

	// What is shown with the error states on or off. The developer view uses it, so it never lists a step that is not
	// on the graph.
	const shown = $derived(visibleGraph(graph, { showErrorRoutes: showErrorStates }));
	const rows = $derived(stateRows(shown.nodes));

	// Every state a step could continue to, named for the list of choices on the edit card. It uses the whole graph
	// and not only what is shown, because a step can continue to a state that is hidden with the error states.
	const targets = $derived(targetOptions(graph.nodes));

	// The names the process can read values from, which the panels of the developer steps check.
	const saved = $derived(savedNames(process, processes));

	// The strip on the canvas and the Flex banner both use this, so they name a state in the same words.
	const placeOf = (code: string) => problemPlace(process, rows, code);

	// The sample hints for this process, while they are shown. They are not worked out from the process yet.
	const hints = $derived(showHints ? (sampleHints[process.process_id] ?? []) : []);

	// The state highlighted on the graph and in the developer view, and whether its card is open. They are held
	// together so choosing a different state always closes a card that was left open.
	let selection = $state<{ code: string | null; open: boolean }>({ code: null, open: false });
	const selectedStateId = $derived(selection.code);

	/**
	 * Tells whether a state has a card of its own to open: an input, a message or a decision, which a person
	 * edits, or a state that a developer sets up, which is shown with its values as words. An end is only
	 * highlighted.
	 */
	function hasCard(state: WorkingState | undefined): boolean {
		return state !== undefined && state.state_type !== 'end';
	}

	// Whether the panel of the workflow settings is open on the right. It takes the place of a state's card, so
	// choosing a state closes it and opening it closes the card.
	let settingsOpen = $state(false);

	// Highlights a state without opening its card, which is what choosing a row in the developer view does.
	function highlight(code: string | null) {
		settingsOpen = false;
		if (code !== selection.code) selection = { code, open: false };
	}

	// The graph or the developer view, whichever is shown.
	let shownView = $state<ProcessCanvas | DeveloperView>();

	// Highlights a state and moves the graph or the developer view to it, which the page calls when a problem is chosen
	// in the bar along the bottom. A problem about the whole process has no state, so it only clears the highlight.
	export function goToState(code: string | null) {
		highlight(code);
		if (code) shownView?.goToState(code);
	}

	// Highlights a state and opens its card when it has one, which is what choosing a box on the graph, the Edit
	// link of a row in the developer view, and adding a new step all do.
	function openCard(code: string | null) {
		settingsOpen = false;
		selection = { code, open: code !== null && hasCard(process.states[code]) };
	}

	// Opens the panel of the workflow settings, which is what the Edit link of its row in the developer view does.
	function openSettings() {
		selection = { code: null, open: false };
		settingsOpen = true;
	}

	// The state whose card is open.
	const openState = $derived(
		selection.open && selection.code ? process.states[selection.code] : undefined
	);

	// Why the last change could not be made, in words, shown over the canvas until it is dismissed. It is empty when
	// there is nothing to say. The canvas shows it and can add to it, so the two share it.
	let messages = $state<string[]>([]);

	/**
	 * Hands a changed process to the page. Any reason left over from an earlier change that could not be made is
	 * cleared first, because it no longer describes what is on the canvas.
	 */
	function applyChange(updated: WorkingProcess) {
		messages = [];
		onChangeProcess(updated);
	}

	// Takes states and lines out of the process, and drops the selection if the selected state went with them.
	function removeFromProcess(deleted: Pick<DeletedElements, 'stateCodes' | 'lines'>) {
		const stateCodes = statesRemovedWith(process, deleted.stateCodes);
		const result = deleteFromJourney(process, { stateCodes, lines: deleted.lines });
		if (!result.ok) {
			messages = [result.reason];
			return;
		}
		applyChange(result.process);
		if (selectedStateId && !(selectedStateId in result.process.states)) highlight(null);
	}

	// Moves a step up or down the journey, taking with it the assign that saves an answer before it, or every state
	// of its module. The graph is arranged again, so the boxes follow the new order of the steps.
	function moveStep(code: string, direction: 'up' | 'down') {
		applyChange((direction === 'up' ? moveEarlier : moveLater)(process, code, stepBlock));
		onRearrange();
	}

	// Whether a step can move up or down, and the calls that move it, for its row in the developer view and for the
	// arrows beside it on the graph when it is selected.
	function reorderFor(code: string): StateReorder {
		return {
			canMoveUp: canMoveEarlier(process, code, stepBlock),
			canMoveDown: canMoveLater(process, code, stepBlock),
			onMoveUp: (stateId: string) => moveStep(stateId, 'up'),
			onMoveDown: (stateId: string) => moveStep(stateId, 'down')
		};
	}

	// Applies the edit card of a step or a decision and closes it, leaving it highlighted. The end is made in the
	// same change when the person chose that a step ends the journey. An option added to the input of a module such
	// as the Choice decision also adds a way out to that module's decision.
	function applyEdit(code: string, updated: WorkingState, endsJourney = false) {
		applyChange(
			applyStateEdit(withRoutesForNewOptions(process, code, updated), code, updated, endsJourney)
		);
		selection = { code, open: false };
	}
</script>

<div class="editor-workspace">
	<!-- The module menu adds shapes to the graph, so it is only shown with the graph. -->
	{#if showModules && view === 'graph'}
		<ModuleMenu categories={moduleCategories} tools={paletteTools} />
	{/if}

	<div class="editor-workspace__body">
		{#if view === 'graph'}
			<!-- The toggle lies over the top left corner of the graph, so the graph keeps its full height. -->
			<div class="editor-workspace__graph-toggle"><ViewToggle bind:view /></div>

			<!-- Choosing a box or a diamond on the graph opens its card, and a step that has just been added opens its
				card too, ready for its words to be typed. -->
			<ProcessCanvas
				bind:this={shownView}
				{process}
				{graph}
				{paletteTools}
				connectedStepKind="input"
				showErrorRoutes={showErrorStates}
				stepOutlineColours={stateOutlineColours}
				{positions}
				{layoutRound}
				{arrangementMemory}
				{onMoveNodes}
				{drafts}
				{onChangeDrafts}
				onChangeProcess={applyChange}
				{onOpenProcess}
				bind:selectedStateId={() => selectedStateId, openCard}
				bind:messages
				onEditState={openCard}
				onDeleteStates={removeFromProcess}
				problemMarks={problemMarks(problems, placeOf)}
				{hints}
				reorder={reorderFor}
			/>
		{:else}
			<DeveloperView
				bind:this={shownView}
				{process}
				{manifest}
				{liveVersion}
				{rows}
				{problems}
				{placeOf}
				bind:view
				{selectedStateId}
				onSelect={highlight}
				onEdit={openCard}
				{reorderFor}
				{settingsOpen}
				onEditSettings={openSettings}
			/>
		{/if}

		<!-- The card of the chosen state opens on the right, beside the graph or the developer view. The workflow settings open
			there too, only from the developer view. -->
		{#if settingsOpen && view === 'developer'}
			<aside
				class="editor-workspace__panel editor-workspace__panel--wide"
				aria-label="Workflow settings"
			>
				<WorkflowSettingsPanel
					{manifest}
					{liveVersion}
					{process}
					onApply={(updated) => {
						onChangeManifest(updated);
						settingsOpen = false;
					}}
					onCancel={() => (settingsOpen = false)}
				/>
			</aside>
		{:else if openState && selection.code}
			{@const code = selection.code}
			<aside
				class={[
					'editor-workspace__panel',
					view === 'developer' &&
						developerStateTypes.includes(openState.state_type) &&
						'editor-workspace__panel--wide'
				]}
				aria-label="Edit card"
			>
				<!-- Shown afresh for each state, so what was typed for one never carries over to another. -->
				{#key code}
					<StatePanel
						{process}
						{code}
						state={openState}
						{view}
						{rows}
						{targets}
						{saved}
						contextItems={stepContext[code] ?? []}
						onContextChange={(items) => onChangeStepContext(code, items)}
						onApply={(updated, endsJourney) => applyEdit(code, updated, endsJourney)}
						onReplace={(updated) => applyChange(replaceState(process, code, updated))}
						onClose={() => (selection = { code, open: false })}
						onRemove={() => removeFromProcess({ stateCodes: [code], lines: [] })}
					/>
				{/key}
			</aside>
		{/if}

		{#if view === 'graph'}
			<!-- Choosing a square highlights its state on the graph and opens its card, the same as choosing its box. The
				arrow closes the card and leaves the state highlighted, or opens the card of the highlighted state, or of
				the first step when nothing is highlighted. -->
			<StepRail
				{rows}
				{selectedStateId}
				onChoose={openCard}
				cardOpen={openState !== undefined}
				onCloseCard={() => (selection = { code: selection.code, open: false })}
				onOpenCard={() => openCard(selection.code ?? rows[0]?.stateId ?? null)}
			/>
		{/if}
	</div>
</div>

<style>
	/* The module menu, while it is shown, runs across the top. Under it sit the graph or the developer view, then the
		card when one is open, then the rail with the graph. */
	.editor-workspace {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
	}

	.editor-workspace__body {
		position: relative;
		display: flex;
		flex: 1 1 auto;
		min-height: 0;
	}

	/* Sits on top of the graph, below the reasons a change was refused, which lie across the top of the graph. It is
		40px from the left, in line with GOV.UK in the header, the name in the toolbar and the developer view. */
	.editor-workspace__graph-toggle {
		position: absolute;
		top: 15px;
		left: 40px;
		z-index: 4;
	}

	.editor-workspace__panel {
		display: flex;
		flex-direction: column;
		flex: 0 0 400px;
		/* Without this, a flex item's automatic minimum size lets its content force the panel wider than its
			flex-basis instead of scrolling within it. */
		min-width: 0;
		min-height: 0;
		background-color: #ffffff;
		border-left: 1px solid #b1b4b6;
	}

	/* The developer view's panels hold rows of technical fields side by side, so they are wider than an edit card.
		The design gives the panel 620px of a 1440px screen, so it keeps that share on a wider screen and never goes
		narrower than 620px. */
	.editor-workspace__panel--wide {
		flex-basis: max(620px, 43%);
	}

	@media (max-width: 900px) {
		.editor-workspace__body {
			flex-direction: column;
		}

		.editor-workspace__panel {
			flex-basis: auto;
			border-left: 0;
			border-top: 1px solid #b1b4b6;
		}
	}
</style>
