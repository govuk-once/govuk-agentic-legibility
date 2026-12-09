<script lang="ts">
	import { goto, pushState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import type { ContextItem } from '$lib/components/edit-cards/context';
	import Progress from '$lib/components/layout/Progress.svelte';
	import ServiceHeader from '$lib/components/layout/ServiceHeader.svelte';
	import { stagesAt } from '$lib/components/layout/progress-stages';
	import {
		saveDraft,
		setOpenDraft,
		type DraftStage,
		type SavedDraft
	} from '$lib/drafts/draft-store';
	import { exampleWorkflow } from '$lib/examples/example-workflow';
	import { tidyCode } from '$lib/graph-kit/tidy-code';
	import { noDrafts, type DraftSet } from '$lib/process-graph/drafts';
	import { listProblems, problemPlace, type ProblemPlace } from '$lib/process-graph/problem-list';
	import type { ArrangementMemory, NodePositions } from '$lib/process-graph/process-graph-types';
	import { processToGraph, visibleGraph } from '$lib/process-graph/process-to-graph';
	import { stateRows } from '$lib/process-graph/state-rows';
	import { savedNames } from '$lib/schema/frontend/saved-names';
	import { withApiCallDefaults } from '$lib/schema/frontend/workflow-settings';
	import type { WorkingProcess, WorkingWorkflow } from '$lib/schema/frontend/working-process';
	import { journeyErrors, journeyWarnings } from '$lib/schema/workflow/validate';
	import type { Manifest } from '$lib/schema/workflow/workflow';
	import { developerErrors, developerWarnings } from '$lib/editor/developer-checks';
	import { stageLinks } from '$lib/editor/stage-links';
	import { stepCounts, totalSteps } from '$lib/editor/step-counts';
	import DraftActions from '$lib/components/editor/DraftActions.svelte';
	import EditorWorkspace from '$lib/components/editor/EditorWorkspace.svelte';
	import ProblemsDrawer from '$lib/components/editor/ProblemsDrawer.svelte';
	import type { EditorView } from '$lib/components/editor/ViewToggle.svelte';

	interface Props {
		// The form or service to edit. One opened from a saved draft may be unfinished, so it is taken in its editing
		// shape.
		workflow: WorkingWorkflow;
		// The saved draft the workflow was opened from, for its id and where its boxes were dragged to. A workflow opened
		// from an example has none, and is given an id the first time it is saved.
		draft?: SavedDraft;
		// The slug of the example the workflow was opened from, kept with the draft so the owner review can compare the
		// two. It is only given when an example is opened, as a draft already holds its own.
		startedFrom?: string;
		// The view shown when the page opens. The owner review opens the developer view, and anything else the graph.
		startView?: EditorView;
	}

	let { workflow, draft, startedFrom, startView = 'graph' }: Props = $props();

	// The workflow being edited. It starts as the one that was loaded and is replaced by a new copy with every change. It
	// is not checked against the schema while it is being edited, because a journey is allowed to be unfinished then.
	let workingWorkflow = $derived<WorkingWorkflow>(workflow);

	// The version of the example the workflow was started from, which stands in for its live version. The developer
	// view checks a version typed in the workflow settings against it. A workflow made from scratch has none.
	const liveVersion = $derived(
		exampleWorkflow(draft?.startedFrom ?? startedFrom)?.manifest.version
	);

	// The id the workflow is saved under, once it has one.
	let draftId = $derived(draft?.id);

	// The id of the process being edited. It is kept in the browser's history, so the Back button goes back to the
	// process before and not out of the editor, which would lose any changes that are not saved. The page opens on the
	// entry process, which is the only one a form has.
	const processId = $derived.by(() => {
		const opened = page.state.processId;
		return opened && opened in workingWorkflow.processes ? opened : workflow.manifest.entry;
	});
	const process = $derived(workingWorkflow.processes[processId]);

	function openProcess(id: string) {
		pushState('', { processId: id });
	}

	// Takes in the changed process and keeps it as the one on the graph.
	function changeProcess(updated: WorkingProcess) {
		workingWorkflow = {
			...workingWorkflow,
			processes: { ...workingWorkflow.processes, [processId]: updated }
		};
		if (tidyGraph) rearrange();
	}

	// Takes in the changed manifest, such as new workflow settings from the developer view, so it is saved with the
	// rest of the workflow.
	function changeManifest(updated: Manifest) {
		workingWorkflow = { ...workingWorkflow, manifest: updated };
	}

	/**
	 * Saves the workflow and where its boxes were dragged to as a draft, at the stage it is going on to, and marks it as
	 * the draft open in this browser tab so the next page opens it. The promise is rejected when the browser will not
	 * store it.
	 */
	async function keepDraft(stage: DraftStage): Promise<void> {
		draftId ??= crypto.randomUUID();
		await saveDraft({
			id: draftId,
			name: workflow.manifest.description,
			stage,
			steps: totalSteps(workingWorkflow.processes),
			workflow: workingWorkflow,
			startedFrom: draft?.startedFrom ?? startedFrom,
			positions: positionsByProcess
		});
		setOpenDraft(draftId);
	}

	// Saves the workflow and goes on to owner review, which opens the same draft. It has passed its check by now, and the review pages check it again when they open it. The API call defaults are filled in first, so the owner
	// signs off the same ones the developer view shows.
	async function sendToOwnerReview(): Promise<boolean> {
		changeManifest(withApiCallDefaults(workingWorkflow.manifest));
		try {
			await keepDraft('Owner review');
		} catch {
			return false;
		}
		await goto(resolve('/owner-review'));
		return true;
	}

	// The positions, the shapes not joined up yet and the agent context below are each kept by the id of their
	// process, because two processes can each have a step with the same code.

	// Where the person has dragged boxes to. It is saved with a draft, beside the workflow and not inside it, because it
	// is only how the graph is drawn.
	let positionsByProcess = $derived<Record<string, NodePositions>>(draft?.positions ?? {});
	const positions = $derived(positionsByProcess[processId] ?? {});

	function moveNodes(moved: NodePositions) {
		positionsByProcess = { ...positionsByProcess, [processId]: { ...positions, ...moved } };
	}

	// Counts how many times the graph of each process has been arranged again since it was first drawn. Between
	// arrangements every box keeps its place.
	let layoutRounds = $state.raw<Record<string, number>>({});
	const layoutRound = $derived(layoutRounds[processId] ?? 0);

	// Arranges the whole graph again and forgets where boxes were dragged to. Moving a step in the journey does this,
	// so the graph follows the new order of the steps.
	function rearrange() {
		positionsByProcess = { ...positionsByProcess, [processId]: {} };
		layoutRounds = { ...layoutRounds, [processId]: layoutRound + 1 };
	}

	// Where every box was last placed, so a process looks the same after another process or the developer view has been
	// shown. Arranging it afresh would move a step that is not joined to the journey away from where it was left. It is
	// not state, because the graph writes to it while it is being drawn.
	let arrangementMemories: Record<string, ArrangementMemory> = {};

	function arrangementMemoryOf(id: string): ArrangementMemory {
		return (arrangementMemories[id] ??= {});
	}

	// Whether the graph is kept tidy, which arranges it again after every change to the journey.
	let tidyGraph = $state(false);

	// Counts how many times the checkbox was ticked, so the graph is shown afresh and fits the view each time.
	let timesTidied = $state(0);

	// Ticking the checkbox arranges the graph of every process, so boxes dragged before are put back. Unticking it
	// leaves every box where it is.
	function changeTidyGraph(tidy: boolean) {
		tidyGraph = tidy;
		if (!tidy) return;
		positionsByProcess = {};
		arrangementMemories = {};
		timesTidied += 1;
	}

	// The shapes placed from the palette that are not in the process yet. They are held here and not beside the
	// graph, because the graph is built again when it is tidied. They are not part of the workflow and are not saved
	// with a draft.
	let draftsByProcess = $state.raw<Record<string, DraftSet>>({});
	const drafts = $derived(draftsByProcess[processId] ?? noDrafts);

	// The context added for the agent, by the code of the step it was added to. It lasts while the page is open. It
	// is not part of the workflow and is not saved.
	let contextByProcess = $state.raw<Record<string, Record<string, ContextItem[]>>>({});
	const stepContext = $derived(contextByProcess[processId] ?? {});

	function changeStepContext(code: string, items: ContextItem[]) {
		contextByProcess = { ...contextByProcess, [processId]: { ...stepContext, [code]: items } };
	}

	// The error routes, and the states only they lead to, are hidden so the questions are easy to follow. The checkbox
	// that shows them is in ShowErrorStates and is not used yet.
	const showErrorStates = false;

	// Whether the best practice hints are drawn on the graph. They are hidden at first.
	let showHints = $state(false);

	// Whether the module menu is shown across the top of the editor. It is hidden at first, which gives the
	// graph more room.
	let showModules = $state(false);

	// Whether the graph or the developer view is shown. It starts with the view the page was opened with.
	let view = $derived<EditorView>(startView);

	// The steps and branches in the toolbar, which are those of the process on the graph.
	const counts = $derived(stepCounts(process));

	// The problems with every process, worked out again with every change, so the bar along the bottom always shows
	// what is wrong now and a problem that is fixed leaves it. The developer steps are checked as well as how each
	// journey connects.
	const problems = $derived(
		listProblems(
			Object.entries(workingWorkflow.processes).map(([id, each]) => ({
				processId: id,
				errors: [
					...journeyErrors(each),
					...developerErrors(each, savedNames(each, workingWorkflow.processes))
				],
				warnings: [...journeyWarnings(each), ...developerWarnings(each)]
			}))
		)
	);

	/**
	 * Names the state a problem is about, by the number it has on the graph of its own process.
	 */
	function placeOf(id: string, code: string): ProblemPlace {
		const each = workingWorkflow.processes[id];
		const shown = visibleGraph(processToGraph(each), { showErrorRoutes: showErrorStates });
		return problemPlace(each, stateRows(shown.nodes), code);
	}

	let workspace = $state<EditorWorkspace>();

	/**
	 * Goes to the state a problem is about, opening its process first when it is not the one on the graph. The
	 * workspace is shown afresh for another process, so the new one has to be in place before it is called.
	 */
	async function goToProblem(id: string, code: string | null) {
		if (id !== processId) {
			openProcess(id);
			await tick();
		}
		workspace?.goToState(code);
	}
</script>

<svelte:head>
	<title>{workflow.manifest.description} | Service Studio</title>
</svelte:head>

<ServiceHeader>
	<Progress stages={stagesAt('Edit', stageLinks)} compact />
</ServiceHeader>

<main class="editor-page">
	<div class="editor-page__toolbar">
		<div class="editor-page__toolbar-summary">
			<h2 class="govuk-heading-s govuk-!-margin-bottom-0 editor-page__toolbar-title">
				{workflow.manifest.description}
			</h2>
			<!-- A form has one process, so there is nothing to choose between. -->
			{#if workingWorkflow.manifest.processes.length > 1}
				<label class="govuk-visually-hidden" for="process-select">Process</label>
				<select
					class="govuk-select govuk-!-font-size-16 editor-page__process-select"
					id="process-select"
					bind:value={() => processId, openProcess}
				>
					{#each workingWorkflow.manifest.processes as listed (listed.process_id)}
						<option value={listed.process_id}>{tidyCode(listed.process_id)}</option>
					{/each}
				</select>
			{/if}
			<div class="editor-page__toolbar-stats">
				<span class="govuk-body-s govuk-!-margin-bottom-0 editor-page__stat">
					<strong>{counts.steps}</strong>
					{counts.steps === 1 ? 'step' : 'steps'}
				</span>
				<span class="govuk-body-s govuk-!-margin-bottom-0 editor-page__stat">
					<strong>{counts.branches}</strong>
					{counts.branches === 1 ? 'branch' : 'branches'}
				</span>
			</div>
			<!-- Modules are added on the graph, so the button is only shown with the graph. -->
			{#if view === 'graph'}
				<button
					class="govuk-button govuk-button--blue govuk-!-margin-bottom-0 editor-page__modules-button"
					type="button"
					aria-expanded={showModules}
					onclick={() => (showModules = !showModules)}
				>
					<svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true">
						<path
							d="M7 2.5V11.5M2.5 7H11.5"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
							stroke-linecap="round"
						/>
					</svg>
					Add module
					<svg
						class="editor-page__modules-arrow"
						width="10"
						height="10"
						viewBox="0 0 10 10"
						aria-hidden="true"
					>
						<path
							d="M2.5 6.25L5 3.75L7.5 6.25"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>
				</button>
			{/if}
		</div>

		<!-- Hints and tidying only affect the graph, so their checkboxes are only shown with it. -->
		{#if view === 'graph'}
			<div class="editor-page__toolbar-controls">
				<div class="govuk-checkboxes govuk-checkboxes--small">
					<div class="govuk-checkboxes__item">
						<input
							class="govuk-checkboxes__input"
							id="show-hints"
							type="checkbox"
							bind:checked={showHints}
						/>
						<label class="govuk-label govuk-checkboxes__label" for="show-hints">Show hints</label>
					</div>
				</div>
				<div class="govuk-checkboxes govuk-checkboxes--small">
					<div class="govuk-checkboxes__item">
						<input
							class="govuk-checkboxes__input"
							id="tidy-graph"
							type="checkbox"
							bind:checked={() => tidyGraph, changeTidyGraph}
						/>
						<label class="govuk-label govuk-checkboxes__label" for="tidy-graph">Tidy graph</label>
					</div>
				</div>
			</div>
		{/if}
	</div>

	<!-- Shown afresh for each process, and when Tidy graph is ticked, because the graph is arranged again then. Each
		time the view fits to the new graph and no state stays selected from the one before. -->
	{#key `${processId}:${timesTidied}`}
		<EditorWorkspace
			bind:this={workspace}
			{process}
			processes={workingWorkflow.processes}
			manifest={workingWorkflow.manifest}
			{liveVersion}
			onChangeManifest={changeManifest}
			{showErrorStates}
			{showHints}
			{showModules}
			bind:view
			{positions}
			{layoutRound}
			arrangementMemory={arrangementMemoryOf(processId)}
			onMoveNodes={moveNodes}
			onRearrange={rearrange}
			{drafts}
			onChangeDrafts={(changed) => (draftsByProcess = { ...draftsByProcess, [processId]: changed })}
			onChangeProcess={changeProcess}
			onOpenProcess={openProcess}
			{stepContext}
			onChangeStepContext={changeStepContext}
			problems={problems.filter((each) => each.processId === processId)}
		/>
	{/key}

	<!-- The problems bar runs along the bottom of the whole editor, under the canvas and the side panel, so the edit
		card ends above it. Opened, its list lies over the bottom of the canvas and the card, and it stays open when
		another process is shown. -->
	<ProblemsDrawer
		{problems}
		{placeOf}
		showProcess={workingWorkflow.manifest.processes.length > 1}
		onSelect={goToProblem}
	>
		{#snippet actions()}
			<DraftActions
				hasProblems={problems.length > 0}
				onSave={async () => {
					await keepDraft('Edit');
					return true;
				}}
				onSend={sendToOwnerReview}
			/>
		{/snippet}
	</ProblemsDrawer>
</main>

<style>
	/* The page takes the height left under the service header, whatever height the header is, so the editor reaches
		the bottom of the window with no gap. It does not grow with its content, which scrolls inside the canvas and
		the side panel instead. */
	.editor-page {
		display: flex;
		flex-direction: column;
		flex: 1 1 0;
		min-height: 0;
		font-family: 'GDS Transport', arial, sans-serif;
	}

	/* Padding matches the service header's own 40px so the title lines up under GOV.UK, and the controls line up under
		the Experimental prototype flag. */
	.editor-page__toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 20px;
		padding: 10px 40px;
		border-bottom: 1px solid #b1b4b6;
	}

	.editor-page__toolbar-summary {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.editor-page__toolbar-title {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* The same height as the counts beside it. The GOV.UK select is too tall for the toolbar. */
	.editor-page__process-select {
		flex-shrink: 0;
		height: 32px;
		padding: 0 5px;
	}

	.editor-page__toolbar-stats {
		flex-shrink: 0;
		display: flex;
		border: 1px solid #b1b4b6;
	}

	.editor-page__stat {
		padding: 5px 15px;
		background-color: #f3f2f1;
	}

	.editor-page__stat + .editor-page__stat {
		border-left: 1px solid #b1b4b6;
	}

	/* A shorter GOV.UK button that sits on one line with the step and branch counts, with a plus before its words and
		an arrow after them. The GOV.UK button is too tall for the toolbar, so its padding is replaced. It is the same
		height as the counts beside it, and has no shadow, so the two line up top and bottom. */
	.editor-page__modules-button {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		flex-shrink: 0;
		height: 32px;
		padding: 0 10px;
		box-shadow: none;
	}

	/* The arrow points up while the menu is open, to show that pressing the button closes it, and down while it is
		closed. */
	.editor-page__modules-button[aria-expanded='false'] .editor-page__modules-arrow {
		transform: rotate(180deg);
	}

	.editor-page__toolbar-controls {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: 15px;
	}

	/* GOV.UK limits a checkbox label to the width of its group less the box, and a group in a row of controls is only
		as wide as its words, so the label would wrap onto two lines. Each label is kept on one line instead. */
	.editor-page__toolbar-controls :global(.govuk-checkboxes__label) {
		white-space: nowrap;
	}
</style>
