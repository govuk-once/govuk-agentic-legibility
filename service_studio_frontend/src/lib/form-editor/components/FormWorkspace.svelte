<script lang="ts">
	import type { ContextItem } from '$lib/components/context';
	import ProcessCanvas from '$lib/process-graph/ProcessCanvas.svelte';
	import StateCard from '$lib/process-graph/StateCard.svelte';
	import StepRail from '$lib/process-graph/StepRail.svelte';
	import { describeState } from '$lib/process-graph/describe-state';
	import type { DraftSet } from '$lib/process-graph/drafts';
	import type { DeletedElements, NodePositions } from '$lib/process-graph/process-graph-types';
	import { processToGraph, stateTitle, stepCount, visibleGraph } from '$lib/process-graph/process-to-graph';
	import { stateRows, targetOptions } from '$lib/process-graph/state-rows';
	import { inputBefore, stateBefore } from '$lib/schema/frontend/choice-answers';
	import { applyStateEdit, canEndJourneyAt, endJourneyAt } from '$lib/schema/frontend/edit-journey';
	import { assignBefore, setStart } from '$lib/schema/frontend/edit-process';
	import { descriptionOf, hasNext } from '$lib/schema/frontend/edit-state';
	import { canMoveEarlier, canMoveLater, moveEarlier, moveLater } from '$lib/schema/frontend/move-state';
	import { deleteFromJourney } from '$lib/schema/frontend/remove-state';
	import { journeyErrors, journeyWarnings } from '$lib/schema/workflow/validate';
	import type { WorkingProcess, WorkingState } from '$lib/schema/frontend/working-process';
	import { sampleHints } from '$lib/hints/sample-hints';
	import ModuleMenu from '$lib/modules/ModuleMenu.svelte';
	import { moduleCategories } from '$lib/modules/module-catalogue';
	import { isInModule, statesOfSameModule } from '$lib/modules/module-group';
	import { withRoutesForNewOptions } from '$lib/modules/option-routes';
	import { formPaletteTools } from '$lib/form-editor/palette-tools';
	import { formStepBlock } from '$lib/form-editor/step-blocks';
	import { formDeveloperStateTypes, formHiddenStateTypes, isEditableInForm } from '$lib/form-editor/schema/form-states';
	import { stateLabels, stateOutlineColours, stateTagColours } from '$lib/form-editor/state-labels';
	import DecisionEditCard from '$lib/form-editor/components/DecisionEditCard.svelte';
	import DeveloperStateCard from '$lib/form-editor/components/DeveloperStateCard.svelte';
	import ProblemsDrawer from '$lib/form-editor/components/ProblemsDrawer.svelte';
	import SaveDraftButton from '$lib/form-editor/components/SaveDraftButton.svelte';
	import StateEditCard from '$lib/form-editor/components/StateEditCard.svelte';

	interface Props {
		process: WorkingProcess;
		// Shows the developer states and the error routes. Off, the graph and the list hold only the form's own steps.
		showDeveloperStates: boolean;
		// Draws the sample best practice hints on the graph.
		showHints: boolean;
		// Shows the module menu across the top. The page holds it, so the menu stays open or closed when this
		// component is shown afresh.
		showModules: boolean;
		// Where the person has dragged boxes to, and the call that records a drag. The page holds them, so they last
		// when the developer states are shown or hidden and this component is shown afresh.
		positions: NodePositions;
		onMoveNodes: (moved: NodePositions) => void;
		// How many times the graph has been arranged again, and the call that arranges it again.
		layoutRound: number;
		onRearrange: () => void;
		// The shapes placed from the palette that are not in the process yet, and the call that records a change to
		// them. The page holds them for the same reason as the positions.
		drafts: DraftSet;
		onChangeDrafts: (drafts: DraftSet) => void;
		// Called with the whole process after it is changed, so the page can keep the new copy.
		onChangeProcess: (process: WorkingProcess) => void;
		// The context added for the agent, by the code of the step it was added to, and the call that records a
		// change to the context of one step. The page holds it for the same reason as the positions.
		stepContext: Record<string, ContextItem[]>;
		onChangeStepContext: (code: string, items: ContextItem[]) => void;
		// Saves the form as a draft, so it can be opened again later, and gives true once it is saved. The promise is
		// rejected when the browser will not store it. The page holds the whole form, so it is the page that saves it.
		onSaveDraft: () => Promise<boolean>;
		// Called when the form has passed its check and goes on to owner review. Says whether it went, because the
		// form is saved first and the browser may refuse to store it.
		onSendToOwnerReview: () => Promise<boolean>;
	}

	let {
		process,
		showDeveloperStates,
		showHints,
		showModules,
		positions,
		onMoveNodes,
		layoutRound,
		onRearrange,
		drafts,
		onChangeDrafts,
		onChangeProcess,
		stepContext,
		onChangeStepContext,
		onSaveDraft,
		onSendToOwnerReview
	}: Props = $props();

	// The graph is built once here and shared, so the canvas and the list always show the same titles and numbers.
	const graph = $derived(processToGraph(process, formHiddenStateTypes));

	// What is shown with the developer states on or off. The list uses it, so it never offers a step that is not
	// on the graph.
	const shown = $derived(
		visibleGraph(graph, { showErrorRoutes: showDeveloperStates, showDeveloperSteps: showDeveloperStates })
	);
	const rows = $derived(stateRows(shown.nodes));
	// The number of numbered steps shown. The rows also hold the decisions, which are not counted.
	const steps = $derived(stepCount(shown));

	// Every state a step could continue to, named for the list of choices on the edit card. It uses the whole graph
	// and not only what is shown, because a step can continue to a state that is hidden with the developer states.
	const targets = $derived(targetOptions(graph.nodes));

	// The problems with the form, worked out again with every change, so the bar along the bottom always shows what
	// is wrong now and a problem that is fixed leaves it.
	const errors = $derived(journeyErrors(process));
	const warnings = $derived(journeyWarnings(process));

	/**
	 * Gives the words that name the state a problem is about: its step number, or its title when it is not a numbered
	 * step, such as a decision. The problems bar and the strip on the canvas name a state in the same words.
	 */
	function placeOf(code: string): { label: string; linkText: string } {
		const number = rows.find((row) => row.stateId === code)?.number;
		const title = stateTitle(process.states[code], code);
		return number === undefined ? { label: title, linkText: `Go to ${title}` } : { label: `Step ${number}`, linkText: `Go to step ${number}` };
	}

	// Every problem with how serious it is, errors first, for the problems bar and the strip on the canvas.
	const problems = $derived([
		...errors.map((problem) => ({ problem, severity: 'error' as const })),
		...warnings.map((problem) => ({ problem, severity: 'warning' as const }))
	]);

	// A mark on the strip down the edge of the canvas for each problem that is about a state.
	const problemMarks = $derived(
		problems.flatMap(({ problem, severity }) =>
			problem.state ? [{ stateId: problem.state, severity, label: `${severity === 'error' ? 'Error' : 'Warning'} at ${placeOf(problem.state).label}: ${problem.title}` }] : []
		)
	);

	// The sample hints for this form, while they are shown. They are not worked out from the form yet.
	const hints = $derived(showHints ? (sampleHints[process.process_id] ?? []) : []);

	// Whether Send was pressed while there were errors. The message by the button shows only while that is so, and
	// goes once the errors are fixed.
	let sendRefused = $state(false);

	// Whether the form could not be sent because the browser would not store its draft.
	let sendFailed = $state(false);

	/**
	 * Sends the form to owner review when it has no errors. Warnings do not stop it. With errors, a message by the
	 * button points to the problems bar instead.
	 */
	async function sendToOwnerReview() {
		sendRefused = errors.length > 0;
		if (!sendRefused) sendFailed = !(await onSendToOwnerReview());
	}

	// The state highlighted on the graph and in the list, and whether its card is open in place of the list. They
	// are held together so choosing a different state always closes a card that was left open.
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

	/**
	 * Finds the input a decision follows, with the number and title it has in the list, for the decision card.
	 * There is none when the decision follows no single input, or the input is not a numbered step.
	 */
	function inputRowBefore(code: string) {
		const found = inputBefore(process, code);
		const row = found && rows.find((candidate) => candidate.stateId === found.code);
		return found && row?.number !== undefined ? { input: found.input, number: row.number, title: row.title } : undefined;
	}

	// Finds the title of the developer step a decision follows, such as an API call, for the decision card.
	function developerStepBefore(code: string): string | undefined {
		const found = stateBefore(process, code);
		return found && formDeveloperStateTypes.includes(found.state.state_type) ? stateTitle(found.state, found.code) : undefined;
	}

	// Highlights a state without opening its card, which is what choosing a card in the list does.
	function highlight(code: string | null) {
		if (code !== selection.code) selection = { code, open: false };
	}

	// Highlights a state and opens its card when it has one, which is what choosing a box on the graph, the Edit
	// link of a card in the list, and adding a new step all do.
	function openCard(code: string | null) {
		selection = { code, open: code !== null && hasCard(process.states[code]) };
	}

	// The state whose card is open.
	const openState = $derived(selection.open && selection.code ? process.states[selection.code] : undefined);
	// The row of the highlighted state, whether or not its card is open, for the line under the heading of the list
	// and the step's edit card. An end has no row, and a decision has a row with no number.
	const selectedRow = $derived(rows.find((row) => row.stateId === selection.code));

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

	/**
	 * Lists a state to take out together with the assign that goes with it. A form saves an answer with an assign
	 * placed straight before the next input or message. That assign is hidden with the developer states, so it is
	 * taken out with its step and is not left behind where the person cannot see it.
	 */
	function withAttachedAssign(code: string): string[] {
		const state = process.states[code];
		const attached = state && isEditableInForm(state) && hasNext(state) ? assignBefore(process, code) : undefined;
		return attached ? [attached, code] : [code];
	}

	// Takes states and lines out of the process, and drops the selection if the selected state went with them. A state
	// that came in with a module takes every other state of that copy of the module with it, so no part of a module
	// is left behind.
	function removeFromProcess(deleted: Pick<DeletedElements, 'stateCodes' | 'lines'>) {
		const withModules = deleted.stateCodes.flatMap((code) => statesOfSameModule(process, code));
		const stateCodes = [...new Set(withModules.flatMap(withAttachedAssign))];
		const result = deleteFromJourney(process, { stateCodes, lines: deleted.lines });
		if (!result.ok) {
			messages = [result.reason];
			return;
		}
		applyChange(result.process);
		if (selectedStateId && !(selectedStateId in result.process.states)) highlight(null);
	}

	// Takes one state out, which is what Remove on its card and the cross on its card in the list do.
	function removeState(code: string) {
		removeFromProcess({ stateCodes: [code], lines: [] });
	}

	// Makes a step the start of the journey and closes its card, because the card was opened before the change.
	function makeStart(code: string) {
		applyChange(setStart(process, code));
		selection = { code, open: false };
	}

	// Ends the journey at a step and closes its card, because the card still holds where the step went before.
	function endJourney(code: string) {
		const result = endJourneyAt(process, code);
		if (!result.ok) {
			messages = [result.reason];
			return;
		}
		applyChange(result.process);
		selection = { code, open: false };
	}

	// Moves a step up or down the journey, taking with it the assign that saves an answer before it, or every state
	// of its module. The graph is arranged again, so the boxes follow the new order of the list.
	function moveStep(code: string, direction: 'up' | 'down') {
		applyChange((direction === 'up' ? moveEarlier : moveLater)(process, code, formStepBlock));
		onRearrange();
	}

	// Applies the edit card of a step or a decision and closes it, leaving it highlighted. The end is made in the
	// same change when the person chose that a step ends the journey. An option added to the input of a module such
	// as the Choice decision also adds a way out to that module's decision.
	function applyEdit(code: string, updated: WorkingState, endsJourney = false) {
		applyChange(applyStateEdit(withRoutesForNewOptions(process, code, updated), code, updated, endsJourney));
		selection = { code, open: false };
	}
</script>

<div class="form-workspace">
	{#if showModules}
		<ModuleMenu categories={moduleCategories} tools={formPaletteTools} />
	{/if}

	<div class="form-workspace__body">
		<!-- Choosing a box or a diamond on the graph opens its card, and a step that has just been added opens its card
			too, ready for its words to be typed. -->
		<ProcessCanvas
			{process}
			{graph}
			paletteTools={formPaletteTools}
			connectedStepKind="input"
			showErrorRoutes={showDeveloperStates}
			showDeveloperSteps={showDeveloperStates}
			stepOutlineColours={stateOutlineColours}
			{positions}
			{layoutRound}
			{onMoveNodes}
			{drafts}
			{onChangeDrafts}
			onChangeProcess={applyChange}
			bind:selectedStateId={() => selectedStateId, openCard}
			bind:messages
			onEditState={openCard}
			onDeleteStates={removeFromProcess}
			{problemMarks}
			{hints}
		/>

		<aside class="form-workspace__panel" aria-label="Steps">
			{#if openState && selection.code && (openState.state_type === 'input' || openState.state_type === 'output') && selectedRow?.number !== undefined}
				{@const code = selection.code}
				<!-- Shown afresh for each step, so what was typed for one step never carries over to another. -->
				{#key code}
					<StateEditCard
						currentState={openState}
						number={selectedRow.number}
						title={selectedRow.title}
						totalSteps={steps}
						targets={targets.filter((target) => target.stateId !== code)}
						contextItems={stepContext[code] ?? []}
						onContextChange={(items) => onChangeStepContext(code, items)}
						onApply={(updated, endsJourney) => applyEdit(code, updated, endsJourney)}
						onCancel={() => (selection = { code, open: false })}
						onSetStart={process.start === code ? undefined : () => makeStart(code)}
						onEndJourney={canEndJourneyAt(process, code) ? () => endJourney(code) : undefined}
						onRemove={() => removeState(code)}
					/>
				{/key}
			{:else if openState && selection.code && openState.state_type === 'choice'}
				{@const code = selection.code}
				<!-- Shown afresh for each decision, so what was chosen for one never carries over to another. -->
				{#key code}
					<DecisionEditCard
						currentState={openState}
						title={stateTitle(openState, code)}
						before={inputRowBefore(code)}
						afterDeveloperStep={developerStepBefore(code)}
						targets={targets.filter((target) => target.stateId !== code)}
						onApply={(updated) => applyEdit(code, updated)}
						onCancel={() => (selection = { code, open: false })}
						onRemove={() => removeState(code)}
					/>
				{/key}
			{:else if openState && selection.code && !isEditableInForm(openState)}
				{@const code = selection.code}
				<DeveloperStateCard
					currentState={openState}
					title={stateTitle(openState, code)}
					tagLabel={stateLabels[openState.state_type]}
					tagColour={stateTagColours[openState.state_type]}
					facts={describeState(openState, code, () => undefined).facts}
					onClose={() => (selection = { code, open: false })}
				/>
			{:else}
				<div class="form-workspace__list">
					<div class="form-workspace__list-header">
						<h2 class="govuk-heading-s govuk-!-margin-bottom-0">Steps</h2>
						<p class="govuk-body-s govuk-!-margin-bottom-0 secondary-text">
							{steps}
							{steps === 1 ? 'step' : 'steps'} · {selectedRow?.number !== undefined ? `step ${selectedRow.number} selected` : 'nothing selected'}
						</p>
					</div>

					<!-- Only the numbered steps have a card here. A decision is chosen on the graph or the rail. -->
					{#each rows as row (row.stateId)}
						{#if row.number !== undefined}
							<StateCard
								stateId={row.stateId}
								number={row.number}
								title={row.title}
								description={descriptionOf(process.states[row.stateId])}
								tagLabel={stateLabels[row.stateType]}
								tagColour={stateTagColours[row.stateType]}
								selected={row.stateId === selectedStateId}
								canMoveUp={canMoveEarlier(process, row.stateId, formStepBlock)}
								canMoveDown={canMoveLater(process, row.stateId, formStepBlock)}
								onSelect={highlight}
								onEdit={openCard}
								onRemove={removeState}
								removeNoun={isInModule(process.states[row.stateId]) ? 'module' : 'step'}
								onMoveUp={(stateId) => moveStep(stateId, 'up')}
								onMoveDown={(stateId) => moveStep(stateId, 'down')}
							/>
						{/if}
					{/each}
				</div>

			{/if}
		</aside>

		<!-- Choosing a square highlights its state on the graph and opens its card, the same as choosing its box. The
			arrow closes the card and leaves the state highlighted, or opens the card of the highlighted state, or of the
			first step when nothing is highlighted. -->
		<StepRail
			{rows}
			{selectedStateId}
			onChoose={openCard}
			cardOpen={openState !== undefined}
			onCloseCard={() => (selection = { code: selection.code, open: false })}
			onOpenCard={() => openCard(selection.code ?? rows[0]?.stateId ?? null)}
		/>
	</div>

	<!-- The problems bar runs along the bottom of the whole editor, under the canvas and the side panel, so the edit
		card ends above it. Opened, its list lies over the bottom of the canvas and the card. -->
	<ProblemsDrawer {problems} {placeOf} onSelect={highlight}>
		{#snippet actions()}
			{#if sendRefused && errors.length > 0}
				<p class="govuk-error-message govuk-!-font-size-16 govuk-!-margin-bottom-0" role="alert">Fix the errors in problems before sending</p>
			{/if}
			{#if sendFailed}
				<p class="govuk-error-message govuk-!-font-size-16 govuk-!-margin-bottom-0" role="alert">The draft could not be saved in this browser, so it was not sent</p>
			{/if}
			<!-- A draft can be saved with errors and warnings, because it is a way to stop part way through or to ask for
				help before the form is finished. -->
			<SaveDraftButton onSave={onSaveDraft} />
			<button class="govuk-button govuk-!-margin-bottom-0" type="button" onclick={sendToOwnerReview}>Send to review</button>
		{/snippet}
	</ProblemsDrawer>
</div>

<style>
	/* The module menu, while it is shown, runs across the top and the problems bar along the bottom. The canvas and the panel sit side
		by side between them. */
	.form-workspace {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
	}

	.form-workspace__body {
		display: flex;
		flex: 1 1 auto;
		min-height: 0;
	}

	.form-workspace__panel {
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

	.form-workspace__list {
		flex: 1 1 auto;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
	}

	.form-workspace__list-header {
		display: flex;
		flex-direction: column;
		gap: 5px;
		padding: 20px 15px 15px;
		border-bottom: 1px solid #b1b4b6;
	}

	@media (max-width: 900px) {
		.form-workspace__body {
			flex-direction: column;
		}

		.form-workspace__panel {
			flex-basis: auto;
			border-left: 0;
			border-top: 1px solid #b1b4b6;
		}
	}
</style>
