<script lang="ts">
	import { goto, pushState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import type { ContextItem } from '$lib/components/context';
	import Progress from '$lib/components/Progress.svelte';
	import ServiceHeader from '$lib/components/ServiceHeader.svelte';
	import { stagesAt } from '$lib/components/progress-stages';
	import {
		saveDraft,
		setOpenDraft,
		type DraftStage,
		type SavedDraft
	} from '$lib/drafts/draft-store';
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
	import { developerErrors, developerWarnings } from '$lib/form-editor/developer-checks';
	import { formCounts, totalSteps } from '$lib/form-editor/form-counts';
	import { formStageLinks } from '$lib/form-editor/form-stage-links';
	import DraftActions from '$lib/form-editor/components/DraftActions.svelte';
	import FormWorkspace from '$lib/form-editor/components/FormWorkspace.svelte';
	import ProblemsDrawer from '$lib/form-editor/components/ProblemsDrawer.svelte';
	import type { EditorView } from '$lib/form-editor/components/ViewToggle.svelte';

	interface Props {
		// The form or service to edit. One opened from a saved draft may be unfinished, so it is taken in its editing
		// shape.
		workflow: WorkingWorkflow;
		// The saved draft the form was opened from, for its id and where its boxes were dragged to. A form opened from an
		// example has none, and is given an id the first time it is saved.
		draft?: SavedDraft;
		// The slug of the example the form was opened from, kept with the draft so the owner review can compare the form
		// with it. It is only given when an example is opened, as a draft already holds its own.
		startedFrom?: string;
		// The view shown when the page opens. The owner review opens the developer view, and anything else the graph.
		startView?: EditorView;
	}

	let { workflow, draft, startedFrom, startView = 'graph' }: Props = $props();

	// The form being edited. It starts as the one that was loaded and is replaced by a new copy with every change. It
	// is not checked against the schema while it is being edited, because a journey is allowed to be unfinished then.
	let workingWorkflow = $derived<WorkingWorkflow>(workflow);

	// The id the form is saved under, once it has one.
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
	}

	// Takes in the changed manifest, such as new workflow settings from the developer view, so it is saved with the
	// rest of the form.
	function changeManifest(updated: Manifest) {
		workingWorkflow = { ...workingWorkflow, manifest: updated };
	}

	/**
	 * Saves the form and where its boxes were dragged to as a draft, at the stage it is going on to, and marks it as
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

	// Saves the form and goes on to owner review, which opens the same draft. The form has passed its check by now,
	// and the review pages check it again when they open it. The API call defaults are filled in first, so the owner
	// signs off the same ones the developer view shows.
	async function sendToOwnerReview(): Promise<boolean> {
		changeManifest(withApiCallDefaults(workingWorkflow.manifest));
		try {
			await keepDraft('Owner review');
		} catch {
			return false;
		}
		await goto(resolve('/owner-review/form'));
		return true;
	}

	// The positions, the shapes not joined up yet and the agent context below are each kept by the id of their
	// process, because two processes can each have a step with the same code.

	// Where the person has dragged boxes to. It is saved with a draft, beside the form and not inside it, because it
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

	// Shows or hides the error states. Every graph is arranged again, because there are more or fewer boxes to place, so
	// boxes dragged before are put back.
	function changeShowErrorStates(show: boolean) {
		positionsByProcess = {};
		arrangementMemories = {};
		showErrorStates = show;
	}

	// The shapes placed from the palette that are not in the process yet. They are held here and not beside the
	// graph, because the graph is built again when the error states are shown or hidden. They are not part of the
	// form and are not saved with a draft.
	let draftsByProcess = $state.raw<Record<string, DraftSet>>({});
	const drafts = $derived(draftsByProcess[processId] ?? noDrafts);

	// The context added for the agent, by the code of the step it was added to. It lasts while the page is open. It
	// is not part of the form and is not saved.
	let contextByProcess = $state.raw<Record<string, Record<string, ContextItem[]>>>({});
	const stepContext = $derived(contextByProcess[processId] ?? {});

	function changeStepContext(code: string, items: ContextItem[]) {
		contextByProcess = { ...contextByProcess, [processId]: { ...stepContext, [code]: items } };
	}

	// The error routes, and the states only they lead to, are hidden at first so the questions are easy to follow.
	let showErrorStates = $state(false);

	// Whether the best practice hints are drawn on the graph. They are hidden at first.
	let showHints = $state(false);

	// Whether the module menu is shown across the top of the editor. It is shown at first, and hiding it gives the
	// graph more room.
	let showModules = $state(true);

	// Whether the graph or the developer view is shown. It starts with the view the page was opened with.
	let view = $derived<EditorView>(startView);

	// The steps and branches in the toolbar, which are those of the process on the graph.
	const counts = $derived(formCounts(process));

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

	let workspace = $state<FormWorkspace>();

	/**
	 * Highlights the state a problem is about, opening its process first when it is not the one on the graph. The
	 * workspace is shown afresh for another process, so the new one has to be in place before it is called.
	 */
	async function goToProblem(id: string, code: string | null) {
		if (id !== processId) {
			openProcess(id);
			await tick();
		}
		workspace?.highlight(code);
	}
</script>

<svelte:head>
	<title>{workflow.manifest.description} | Service Studio</title>
</svelte:head>

<ServiceHeader>
	<Progress stages={stagesAt('Edit', formStageLinks)} compact />
</ServiceHeader>

<main class="form-editor-page">
	<div class="form-editor-page__toolbar">
		<div class="form-editor-page__toolbar-summary">
			<h2 class="govuk-heading-s govuk-!-margin-bottom-0 form-editor-page__toolbar-title">
				{workflow.manifest.description}
			</h2>
			<!-- A form has one process, so there is nothing to choose between. -->
			{#if workingWorkflow.manifest.processes.length > 1}
				<label class="govuk-visually-hidden" for="process-select">Process</label>
				<select
					class="govuk-select govuk-!-font-size-16 form-editor-page__process-select"
					id="process-select"
					bind:value={() => processId, openProcess}
				>
					{#each workingWorkflow.manifest.processes as listed (listed.process_id)}
						<option value={listed.process_id}>{tidyCode(listed.process_id)}</option>
					{/each}
				</select>
			{/if}
			<div class="form-editor-page__toolbar-stats">
				<span class="govuk-body-s govuk-!-margin-bottom-0 form-editor-page__stat">
					<strong>{counts.steps}</strong>
					{counts.steps === 1 ? 'step' : 'steps'}
				</span>
				<span class="govuk-body-s govuk-!-margin-bottom-0 form-editor-page__stat">
					<strong>{counts.branches}</strong>
					{counts.branches === 1 ? 'branch' : 'branches'}
				</span>
			</div>
			<!-- Modules are added on the graph, so the button is only shown with the graph. -->
			{#if view === 'graph'}
				<button
					class="govuk-button govuk-button--blue govuk-!-margin-bottom-0 form-editor-page__modules-button"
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
						class="form-editor-page__modules-arrow"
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

		<!-- The hints and the error states are only drawn on the graph, so their checkboxes are only shown with it. -->
		{#if view === 'graph'}
			<div class="form-editor-page__toolbar-controls">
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
							id="show-error-states"
							type="checkbox"
							bind:checked={() => showErrorStates, changeShowErrorStates}
						/>
						<label class="govuk-label govuk-checkboxes__label" for="show-error-states">
							Show error states
						</label>
					</div>
				</div>
			</div>
		{/if}
	</div>

	<!-- Shown afresh for each process, and when the error states are shown or hidden, because the graph is arranged
		again then. Each time the view fits to the new graph and no state stays selected from the one before. -->
	{#key `${processId}:${showErrorStates}`}
		<FormWorkspace
			bind:this={workspace}
			{process}
			processes={workingWorkflow.processes}
			manifest={workingWorkflow.manifest}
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
	.form-editor-page {
		display: flex;
		flex-direction: column;
		flex: 1 1 0;
		min-height: 0;
		font-family: 'GDS Transport', arial, sans-serif;
	}

	/* Padding matches the service header's own 40px so the title lines up under GOV.UK, and the controls line up under
		the Experimental prototype flag. */
	.form-editor-page__toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 20px;
		padding: 10px 40px;
		border-bottom: 1px solid #b1b4b6;
	}

	.form-editor-page__toolbar-summary {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.form-editor-page__toolbar-title {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* The same height as the counts beside it. The GOV.UK select is too tall for the toolbar. */
	.form-editor-page__process-select {
		flex-shrink: 0;
		height: 32px;
		padding: 0 5px;
	}

	.form-editor-page__toolbar-stats {
		flex-shrink: 0;
		display: flex;
		border: 1px solid #b1b4b6;
	}

	.form-editor-page__stat {
		padding: 5px 15px;
		background-color: #f3f2f1;
	}

	.form-editor-page__stat + .form-editor-page__stat {
		border-left: 1px solid #b1b4b6;
	}

	/* A shorter GOV.UK button that sits on one line with the step and branch counts, with a plus before its words and
		an arrow after them. The GOV.UK button is too tall for the toolbar, so its padding is replaced. It is the same
		height as the counts beside it, and has no shadow, so the two line up top and bottom. */
	.form-editor-page__modules-button {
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
	.form-editor-page__modules-button[aria-expanded='false'] .form-editor-page__modules-arrow {
		transform: rotate(180deg);
	}

	.form-editor-page__toolbar-controls {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: 15px;
	}

	/* GOV.UK limits a checkbox label to the width of its group less the box, and a group in a row of controls is only
		as wide as its words, so the label would wrap onto two lines. Each label is kept on one line instead. */
	.form-editor-page__toolbar-controls :global(.govuk-checkboxes__label) {
		white-space: nowrap;
	}
</style>
