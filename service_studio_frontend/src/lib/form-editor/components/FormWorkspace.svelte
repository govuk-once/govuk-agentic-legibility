<script module lang="ts">
	// The ways the form can be shown: as a graph, as a list of its steps, or as the list a developer uses to set up the
	// technical steps and the settings of the whole workflow.
	export type EditorView = 'graph' | 'list' | 'developer';
</script>

<script lang="ts">
	import type { ContextItem } from '$lib/components/context';
	import ProcessCanvas from '$lib/process-graph/ProcessCanvas.svelte';
	import StateCard from '$lib/process-graph/StateCard.svelte';
	import StepRail from '$lib/process-graph/StepRail.svelte';
	import type { DraftSet } from '$lib/process-graph/drafts';
	import type { DeletedElements, NodePositions } from '$lib/process-graph/process-graph-types';
	import { processToGraph, stateTitle, visibleGraph } from '$lib/process-graph/process-to-graph';
	import { stateRows, targetOptions } from '$lib/process-graph/state-rows';
	import { inputBefore, stateBefore } from '$lib/schema/frontend/choice-answers';
	import { applyStateEdit } from '$lib/schema/frontend/edit-journey';
	import { assignBefore } from '$lib/schema/frontend/edit-process';
	import { hasNext, replaceState } from '$lib/schema/frontend/edit-state';
	import { canMoveEarlier, canMoveLater, moveEarlier, moveLater } from '$lib/schema/frontend/move-state';
	import { deleteFromJourney } from '$lib/schema/frontend/remove-state';
	import { journeyErrors, journeyWarnings } from '$lib/schema/workflow/validate';
	import { developerErrors, developerWarnings } from '$lib/form-editor/developer-checks';
	import type { WorkingApiCall, WorkingChoice, WorkingProcess, WorkingState } from '$lib/schema/frontend/working-process';
	import { sampleHints } from '$lib/hints/sample-hints';
	import ModuleIcon from '$lib/modules/ModuleIcon.svelte';
	import ModuleMenu from '$lib/modules/ModuleMenu.svelte';
	import { moduleCategories } from '$lib/modules/module-catalogue';
	import { statesOfSameModule } from '$lib/modules/module-group';
	import { withRoutesForNewOptions } from '$lib/modules/option-routes';
	import { formPaletteTools } from '$lib/form-editor/palette-tools';
	import { formStepBlock } from '$lib/form-editor/step-blocks';
	import { wayOutLabels } from '$lib/form-editor/decision-rows';
	import { routesOf } from '$lib/schema/frontend/routes';
	import { formDeveloperStateTypes, isEditableInForm } from '$lib/form-editor/schema/form-states';
	import { answerKindLabels, stateHeading, stateLabels, stateOutlineColours, stateTagColours } from '$lib/form-editor/state-labels';
	import { stepValuesSummary } from '$lib/form-editor/step-values/step-values';
	import { savedNames } from '$lib/schema/frontend/saved-names';
	import { callWithEndpoint, type FlexEndpoint } from '$lib/form-editor/flex-connections';	import { describeDuration } from '$lib/process-graph/describe-value';
	import { durationFrom } from '$lib/schema/workflow/durations';
	import { workflowSettingsOf } from '$lib/schema/frontend/workflow-settings';
	import type { Manifest } from '$lib/schema/workflow/workflow';
	import DecisionEditCard from '$lib/form-editor/components/DecisionEditCard.svelte';
	import ApiCallPanel from '$lib/form-editor/components/ApiCallPanel.svelte';
	import AssignValues from '$lib/form-editor/components/AssignValues.svelte';
	import DeveloperPanel from '$lib/form-editor/components/DeveloperPanel.svelte';
	import ReadOnlyStateCard from '$lib/form-editor/components/ReadOnlyStateCard.svelte';
	import StepSchemaDetails from '$lib/form-editor/components/StepSchemaDetails.svelte';
	import WaitValues from '$lib/form-editor/components/WaitValues.svelte';
	import ProblemsDrawer from '$lib/form-editor/components/ProblemsDrawer.svelte';
	import SaveDraftButton from '$lib/form-editor/components/SaveDraftButton.svelte';
	import StateEditCard from '$lib/form-editor/components/StateEditCard.svelte';
	import WorkflowSettingsPanel from '$lib/form-editor/components/WorkflowSettingsPanel.svelte';

	interface Props {
		process: WorkingProcess;
		// The manifest of the form, for the settings of the whole workflow that the developer view shows, and the call
		// that hands back a changed copy of it.
		manifest: Manifest;
		onChangeManifest: (manifest: Manifest) => void;
		// Shows the error routes and the states that only they lead to.
		showErrorStates: boolean;
		// Draws the sample best practice hints on the graph.
		showHints: boolean;
		// Shows the module menu across the top. The page holds it, so the menu stays open or closed when this
		// component is shown afresh.
		showModules: boolean;
		// Whether the graph or the list is shown. The page holds it for the same reason as the module menu, and hides
		// the Add module button while the list is shown.
		view: EditorView;
		// Where the person has dragged boxes to, and the call that records a drag. The page holds them, so they last
		// when the error states are shown or hidden and this component is shown afresh.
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
		manifest,
		onChangeManifest,
		showErrorStates,
		showHints,
		showModules,
		view = $bindable(),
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
	const graph = $derived(processToGraph(process));

	// What is shown with the error states on or off. The list uses it, so it never offers a step that is not on the
	// graph.
	const shown = $derived(visibleGraph(graph, { showErrorRoutes: showErrorStates }));
	const rows = $derived(stateRows(shown.nodes));

	// Every state a step could continue to, named for the list of choices on the edit card. It uses the whole graph
	// and not only what is shown, because a step can continue to a state that is hidden with the error states.
	const targets = $derived(targetOptions(graph.nodes));

	// The problems with the form, worked out again with every change, so the bar along the bottom always shows what
	// is wrong now and a problem that is fixed leaves it. The developer steps are checked as well as how the journey
	// connects.
	const errors = $derived([...journeyErrors(process), ...developerErrors(process)]);
	const warnings = $derived([...journeyWarnings(process), ...developerWarnings(process)]);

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

	// The states with at least one error or warning, so the developer view can tint the steps that still need an edit.
	const statesWithProblems = $derived(new Set(problems.flatMap(({ problem }) => (problem.state ? [problem.state] : []))));

	// The API Call steps in journey order, and those not connected to Flex yet, for the Flex banner in the developer
	// view. Not connected is the same warning the problems bar shows, so the banner and the bar always agree.
	const apiCallRows = $derived(rows.filter((row) => row.stateType === 'api_call'));
	const unconnectedRows = $derived(
		apiCallRows.filter((row) => warnings.some((problem) => problem.kind === 'not_connected' && problem.state === row.stateId))
	);

	// A mark on the strip down the edge of the canvas for each problem that is about a state.
	const problemMarks = $derived(
		problems.flatMap(({ problem, severity }) =>
			problem.state ? [{ stateId: problem.state, severity, label: `${severity === 'error' ? 'Error' : 'Warning'} at ${placeOf(problem.state).label}: ${problem.title}` }] : []
		)
	);

	// The sample hints for this form, while they are shown. They are not worked out from the form yet.
	const hints = $derived(showHints ? (sampleHints[process.process_id] ?? []) : []);

	// Whether Send was pressed while there were problems. The message by the button shows only while that is so, and
	// goes once the problems are fixed.
	let sendRefused = $state(false);

	// Whether the form could not be sent because the browser would not store its draft.
	let sendFailed = $state(false);

	/**
	 * Sends the form to owner review when it has no errors and no warnings, because a form must be finished before its
	 * owner reviews it. Otherwise a message by the button points to the problems bar instead.
	 */
	async function sendToOwnerReview() {
		sendRefused = problems.length > 0;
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
	 * Names each way out of a decision, for its card and for the Goes to column of the list. A decision that follows a
	 * developer step, such as an API call, has its ways out named by their rules, because they test what that step
	 * saved and not an answer.
	 */
	function decisionLabels(code: string, state: WorkingChoice): string[] {
		const found = stateBefore(process, code);
		const afterDeveloperStep = found !== undefined && formDeveloperStateTypes.includes(found.state.state_type);
		return wayOutLabels(state, inputBefore(process, code)?.input, afterDeveloperStep);
	}

	/**
	 * Names the state a way out leads to, the same as the lists of choices name it.
	 */
	function nameOf(target: string | undefined): string {
		return target === undefined ? 'Nothing yet' : (targets.find((option) => option.stateId === target)?.label ?? target);
	}

	/**
	 * Says where a state leads, for the Goes to column of the list, naming each state the way the edit cards list
	 * them. A decision with two ways out names both in the words its card gives them. One with more says how many
	 * there are, because the full list would not fit in a row.
	 */
	function goesTo(code: string): string[] {
		const state = process.states[code];
		if (state.state_type !== 'choice') return [nameOf(routesOf(state).find((route) => route.kind === 'next')?.target)];

		const wayOuts = [...state.rules.map((rule) => rule.next), state.default];
		if (wayOuts.length > 2) return [`Depends on the answer, ${wayOuts.length} routes`];
		const labels = decisionLabels(code, state);
		return wayOuts.map((target, index) => `${labels[index]}: ${nameOf(target)}`);
	}

	/**
	 * Says in a few words what a state does technically, for the developer view. A developer step shows its main
	 * values as the schema holds them, an input the kind of answer it takes, and a decision how many routes leave it.
	 */
	function technicalDetail(state: WorkingState): string {
		if (state.state_type === 'input') return answerKindLabels[state.schema.kind];
		if (state.state_type === 'choice') return `${state.rules.length + 1} routes`;
		return stepValuesSummary(state);
	}

	// The settings of the whole workflow in a line, for the row at the top of the developer view. A call is tried as
	// many times as max_attempts says, the first try included.
	const settingsSummary = $derived.by(() => {
		const settings = workflowSettingsOf(manifest);
		const callTimeout = describeDuration(durationFrom(Number(settings.callTimeout), 'seconds'));
		const tries = settings.attempts === '1' ? 'once' : `${settings.attempts} times`;
		return `Run timeout ${describeDuration(manifest.executor.run_timeout)}. API Calls time out after ${callTimeout} and are tried ${tries}.`;
	});

	// Whether the panel of the workflow settings is open on the right. It takes the place of a state's card, so
	// choosing a state closes it and opening it closes the card.
	let settingsOpen = $state(false);

	// Highlights a state without opening its card, which is what choosing a card in the list does.
	function highlight(code: string | null) {
		settingsOpen = false;
		if (code !== selection.code) selection = { code, open: false };
	}

	// Highlights a state and opens its card when it has one, which is what choosing a box on the graph, the Edit
	// link of a card in the list, and adding a new step all do.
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
	 * placed straight before the next input or message. The step and that assign are taken out together, in the same
	 * way as they move together.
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

	// Takes one state out, which is what Remove on its edit card does.
	function removeState(code: string) {
		removeFromProcess({ stateCodes: [code], lines: [] });
	}

	// Moves a step up or down the journey, taking with it the assign that saves an answer before it, or every state
	// of its module. The graph is arranged again, so the boxes follow the new order of the list.
	function moveStep(code: string, direction: 'up' | 'down') {
		applyChange((direction === 'up' ? moveEarlier : moveLater)(process, code, formStepBlock));
		onRearrange();
	}

	// Whether a step can move up or down, and the calls that move it, for its row in the list and in the developer view.
	function reorderFor(code: string) {
		return {
			canMoveUp: canMoveEarlier(process, code, formStepBlock),
			canMoveDown: canMoveLater(process, code, formStepBlock),
			onMoveUp: (stateId: string) => moveStep(stateId, 'up'),
			onMoveDown: (stateId: string) => moveStep(stateId, 'down')
		};
	}

	// Applies the edit card of a step or a decision and closes it, leaving it highlighted. The end is made in the
	// same change when the person chose that a step ends the journey. An option added to the input of a module such
	// as the Choice decision also adds a way out to that module's decision.
	function applyEdit(code: string, updated: WorkingState, endsJourney = false) {
		applyChange(applyStateEdit(withRoutesForNewOptions(process, code, updated), code, updated, endsJourney));
		selection = { code, open: false };
	}

	// The names the journey saves values under, so a wait set from a saved value is checked against them.
	const journeyNames = $derived(savedNames(process));

	// Connects an API call to the endpoint selected in its panel straight away, and the panel stays open so the values
	// the endpoint filled in can be changed before they are applied.
	function selectEndpoint(code: string, call: WorkingApiCall, endpoint: FlexEndpoint) {
		applyChange(replaceState(process, code, callWithEndpoint(call, endpoint)));
	}
</script>

{#snippet viewToggle()}
	<div class="view-toggle" role="group" aria-label="View">
		<button class="view-toggle__button" type="button" aria-pressed={view === 'graph'} onclick={() => (view = 'graph')}>Graph</button>
		<button class="view-toggle__button" type="button" aria-pressed={view === 'list'} onclick={() => (view = 'list')}>List</button>
		<button class="view-toggle__button" type="button" aria-pressed={view === 'developer'} onclick={() => (view = 'developer')}>
			Developer
		</button>
	</div>
{/snippet}

<div class="form-workspace">
	<!-- The module menu adds shapes to the graph, so it is only shown with the graph. -->
	{#if showModules && view === 'graph'}
		<ModuleMenu categories={moduleCategories} tools={formPaletteTools} />
	{/if}

	<div class="form-workspace__body">
		{#if view === 'graph'}
			<!-- The toggle lies over the top left corner of the graph, so the graph keeps its full height. -->
			<div class="form-workspace__graph-toggle">{@render viewToggle()}</div>

			<!-- Choosing a box or a diamond on the graph opens its card, and a step that has just been added opens its
				card too, ready for its words to be typed. -->
			<ProcessCanvas
				{process}
				{graph}
				paletteTools={formPaletteTools}
				connectedStepKind="input"
				showErrorRoutes={showErrorStates}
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
		{:else if view === 'list'}
			<div class="form-workspace__list">
				<div class="form-workspace__list-toggle">{@render viewToggle()}</div>

				<!-- The headings name the columns for a sighted person. Each row is named in full to a screen reader, so
					the headings are hidden from it. -->
				<div class="form-workspace__list-headings" aria-hidden="true">
					<span></span>
					<span class="govuk-body-s govuk-!-margin-bottom-0">No.</span>
					<span class="govuk-body-s govuk-!-margin-bottom-0">Step</span>
					<span class="govuk-body-s govuk-!-margin-bottom-0">Type</span>
					<span class="govuk-body-s govuk-!-margin-bottom-0">Goes to</span>
					<span></span>
				</div>

				<!-- A step is removed from the graph or its card, not from the list. -->
				{#each rows as row (row.stateId)}
					<StateCard
						stateId={row.stateId}
						number={row.number}
						title={row.title}
						tagLabel={stateLabels[row.stateType]}
						tagColour={stateTagColours[row.stateType]}
						selected={row.stateId === selectedStateId}
						reorder={reorderFor(row.stateId)}
						onSelect={highlight}
						onEdit={openCard}
					>
						<div class="form-workspace__cell">
							{#each goesTo(row.stateId) as line, index (index)}
								<p class="govuk-body govuk-!-margin-bottom-0">{line}</p>
							{/each}
						</div>
					</StateCard>
				{/each}
			</div>
		{:else}
			<!-- The developer view lists the same steps, which move up and down in the same way as in the list. Each row
				says what the step does technically. The steps a developer sets up are tinted green when ready and yellow
				when they need a fix, and the others can still be opened. -->
			<div class="form-workspace__list form-workspace__list--developer">
				<div class="form-workspace__list-toggle form-workspace__developer-toolbar">
					{@render viewToggle()}
					<!-- The Flex banner says how many API Call steps still need connecting and opens the first of them. It is
						yellow while any need connecting and green once every one is, in the same colours as the developer
						rows, and a form with no API Calls has no banner. -->
					{#if apiCallRows.length > 0}
						{@const firstUnconnected = unconnectedRows[0]}
						<div class={['form-workspace__flex-banner', firstUnconnected ? 'form-workspace__flex-banner--needs-fix' : 'form-workspace__flex-banner--ready']}>
							<span class="flex-connection-panel__mark" aria-hidden="true"></span>
							<p class="govuk-body-s govuk-!-margin-bottom-0">
								{#if firstUnconnected}
									{unconnectedRows.length} unconnected Flex {unconnectedRows.length === 1 ? 'endpoint' : 'endpoints'}
								{:else}
									All endpoints connected to Flex
								{/if}
							</p>
							{#if firstUnconnected}
								<button
									type="button"
									class="govuk-link govuk-body-s govuk-!-margin-bottom-0 form-workspace__flex-banner-link"
									onclick={() => openCard(firstUnconnected.stateId)}
								>
									{placeOf(firstUnconnected.stateId).linkText}
								</button>
							{/if}
						</div>
					{/if}
				</div>

				<div class={['form-workspace__settings-row', settingsOpen && 'form-workspace__settings-row--open']}>
					<span class="icon-tile"><ModuleIcon name="workflow_settings" /></span>
					<div class="form-workspace__settings-text">
						<p class="govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-0">Workflow settings</p>
						<p class="govuk-body-s govuk-!-margin-bottom-0 secondary-text">{settingsSummary}</p>
					</div>
					<button type="button" class="govuk-link govuk-body-s govuk-!-margin-bottom-0 form-workspace__settings-edit" onclick={openSettings}>
						Edit<span class="govuk-visually-hidden"> workflow settings</span>
					</button>
				</div>

				<div class="form-workspace__list-headings" aria-hidden="true">
					<span></span>
					<span class="govuk-body-s govuk-!-margin-bottom-0">No.</span>
					<span class="govuk-body-s govuk-!-margin-bottom-0">Step</span>
					<span class="govuk-body-s govuk-!-margin-bottom-0">Type</span>
					<span class="govuk-body-s govuk-!-margin-bottom-0">Technical detail</span>
					<span></span>
				</div>

				{#each rows as row (row.stateId)}
					{@const state = process.states[row.stateId]}
					{@const isDeveloperStep = formDeveloperStateTypes.includes(state.state_type)}
					<StateCard
						stateId={row.stateId}
						number={row.number}
						title={row.title}
						tagLabel={stateLabels[row.stateType]}
						tagColour={stateTagColours[row.stateType]}
						selected={row.stateId === selectedStateId}
						tint={isDeveloperStep ? (statesWithProblems.has(row.stateId) ? 'needs-fix' : 'ready') : undefined}
						reorder={reorderFor(row.stateId)}
						onSelect={highlight}
						onEdit={openCard}
					>
						<p class={['govuk-body govuk-!-margin-bottom-0 form-workspace__cell', isDeveloperStep ? 'schema-value' : 'secondary-text']}>
							{technicalDetail(state)}
						</p>
					</StateCard>
				{/each}
			</div>
		{/if}

		<!-- The card of the chosen state opens on the right, beside the graph or the list. The workflow settings open
			there too, only from the developer view. -->
		{#if settingsOpen && view === 'developer'}
			<aside class="form-workspace__panel form-workspace__panel--wide" aria-label="Workflow settings">
				<WorkflowSettingsPanel
					{manifest}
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
			<!-- In the developer view a step a developer sets up opens a wide panel where its values are changed, and an
				input, a message or a decision opens a read only card of its schema values, because those are edited in the
				graph and the list. Anywhere else a developer step opens a card that only names it. -->
			{@const developerPanel = view === 'developer' && formDeveloperStateTypes.includes(openState.state_type)}
			<aside class={['form-workspace__panel', developerPanel && 'form-workspace__panel--wide']} aria-label="Edit card">
				{#if view === 'developer' && (openState.state_type === 'input' || openState.state_type === 'output' || openState.state_type === 'choice')}
					<ReadOnlyStateCard currentState={openState} title={stateTitle(openState, code)} onClose={() => (selection = { code, open: false })}>
						<StepSchemaDetails
							state={openState}
							rowLabels={openState.state_type === 'choice' ? decisionLabels(code, openState) : undefined}
							{nameOf}
						/>
					</ReadOnlyStateCard>
				{:else if (openState.state_type === 'input' || openState.state_type === 'output') && selectedRow?.number !== undefined}
					<!-- Shown afresh for each step, so what was typed for one step never carries over to another. -->
					{#key code}
						<StateEditCard
							currentState={openState}
							number={selectedRow.number}
							title={selectedRow.title}
							targets={targets.filter((target) => target.stateId !== code)}
							contextItems={stepContext[code] ?? []}
							onContextChange={(items) => onChangeStepContext(code, items)}
							onApply={(updated, endsJourney) => applyEdit(code, updated, endsJourney)}
							onCancel={() => (selection = { code, open: false })}
							onRemove={() => removeState(code)}
						/>
					{/key}
				{:else if openState.state_type === 'choice'}
					<!-- Shown afresh for each decision, so what was chosen for one never carries over to another. -->
					{#key code}
						<DecisionEditCard
							currentState={openState}
							title={stateTitle(openState, code)}
							rowLabels={decisionLabels(code, openState)}
							targets={targets.filter((target) => target.stateId !== code)}
							onApply={(updated) => applyEdit(code, updated)}
							onCancel={() => (selection = { code, open: false })}
							onRemove={() => removeState(code)}
						/>
					{/key}
				{:else if developerPanel}
					{@const title = stateTitle(openState, code)}
					<!-- Shown afresh for each step, so what was typed for one step never carries over to another. -->
					{#key code}
						<DeveloperPanel {...stateHeading(openState)} {title}>
							{#if openState.state_type === 'wait'}
								<WaitValues
									{title}
									state={openState}
									saved={journeyNames}
									onapply={(updated) => applyEdit(code, updated)}
									oncancel={() => (selection = { code, open: false })}
								/>
							{:else if openState.state_type === 'assign'}
								<AssignValues
									{title}
									state={openState}
									onapply={(updated) => applyEdit(code, updated)}
									oncancel={() => (selection = { code, open: false })}
								/>
							{:else if openState.state_type === 'api_call'}
								{@const call = openState}
								<ApiCallPanel
									{title}
									{call}
									saved={journeyNames}
									onSelectEndpoint={(endpoint) => selectEndpoint(code, call, endpoint)}
									onapply={(updated) => applyEdit(code, updated)}
									oncancel={() => (selection = { code, open: false })}
								/>
							{/if}
						</DeveloperPanel>
					{/key}
				{:else if !isEditableInForm(openState)}
					<ReadOnlyStateCard currentState={openState} title={stateTitle(openState, code)} onClose={() => (selection = { code, open: false })}>
						<div class="govuk-inset-text govuk-!-margin-top-0 govuk-!-margin-bottom-0">This step is configured in developer view.</div>
					</ReadOnlyStateCard>
				{/if}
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

	<!-- The problems bar runs along the bottom of the whole editor, under the canvas and the side panel, so the edit
		card ends above it. Opened, its list lies over the bottom of the canvas and the card. -->
	<ProblemsDrawer {problems} {placeOf} onSelect={highlight}>
		{#snippet actions()}
			{#if sendRefused && problems.length > 0}
				<p class="govuk-error-message govuk-!-font-size-16 govuk-!-margin-bottom-0" role="alert">Fix the errors and warnings in problems before sending</p>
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
	/* The module menu, while it is shown, runs across the top and the problems bar along the bottom. Between them sit
		the graph or the list, then the card when one is open, then the rail with the graph. */
	.form-workspace {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
	}

	.form-workspace__body {
		position: relative;
		display: flex;
		flex: 1 1 auto;
		min-height: 0;
	}

	/* Sits on top of the graph, below the reasons a change was refused, which lie across the top of the graph. It is
		40px from the left, in line with GOV.UK in the header, the form name in the toolbar and the list. */
	.form-workspace__graph-toggle {
		position: absolute;
		top: 15px;
		left: 40px;
		z-index: 4;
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

	/* The developer view's panels hold rows of technical fields side by side, so they are wider than an edit card.
		The design gives the panel 620px of a 1440px screen, so it keeps that share on a wider screen and never goes
		narrower than 620px. */
	.form-workspace__panel--wide {
		flex-basis: max(620px, 43%);
	}

	/* The list takes the width the graph had, and scrolls on its own. It is a grid whose columns are the arrows, the
		number, the step, the type, where it goes and Edit. Each row takes these columns from it, so the columns line
		up. The type column is wider than its longest tag, which leaves a gap before where it goes, and the step column
		takes two parts of the space left to the three parts where it goes takes. */
	.form-workspace__list {
		flex: 1 1 auto;
		min-width: 0;
		overflow-y: auto;
		display: grid;
		grid-template-columns: auto auto minmax(0, 2fr) 150px minmax(0, 3fr) auto;
		align-content: start;
		column-gap: 15px;
	}

	/* The toggle stays at the top while the list scrolls under it, so the graph is always one click away. It is drawn
		above the rows, which are positioned so their arrows sit over their click targets. */
	.form-workspace__list-toggle {
		position: sticky;
		top: 0;
		z-index: 2;
		grid-column: 1 / -1;
		padding: 15px 40px;
		background-color: #ffffff;
	}

	/* In the developer view the Flex banner sits beside the toggle and takes the rest of the row. The row stretches
		the banner to the height of the toggle, and its right padding matches the rows below, so the banner ends level
		with their Edit links. */
	.form-workspace__developer-toolbar {
		display: flex;
		align-items: stretch;
		gap: 15px;
		padding-right: 20px;
	}

	/* The link is pushed to the right of the banner. */
	.form-workspace__flex-banner {
		flex: 1 1 auto;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 15px;
	}

	/* The same pale yellow and pale green as the developer rows that need a fix and those that are ready. */
	.form-workspace__flex-banner--needs-fix {
		background-color: #fffdf2;
	}

	/* The square is orange while a call still needs connecting, so it does not read as connected. */
	.form-workspace__flex-banner--needs-fix .flex-connection-panel__mark {
		background-color: #f7996a;
	}

	.form-workspace__flex-banner--ready {
		background-color: #f3f9f9;
	}

	.form-workspace__flex-banner-link {
		margin-left: auto;
		white-space: nowrap;
	}

	/* The developer view shows the technical detail of each step where it goes. Its panel is wide, so on a smaller
		screen the step and its technical detail keep a readable width and the list scrolls sideways instead of
		squeezing them over each other. */
	.form-workspace__list--developer {
		grid-template-columns: auto auto minmax(150px, 2fr) 150px minmax(150px, 3fr) auto;
		overflow-x: auto;
	}

	.form-workspace__list-headings {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		padding: 10px 20px 10px 40px;
		background-color: #f3f2f1;
		border-bottom: 1px solid #b1b4b6;
	}

	/* A cell of a row that holds text of any length, which wraps inside its column rather than widening it. */
	.form-workspace__cell {
		display: flex;
		flex-direction: column;
		gap: 5px;
		min-width: 0;
	}

	/* The settings of the whole workflow sit above the steps, because they apply to every step. */
	.form-workspace__settings-row {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		gap: 15px;
		padding: 15px 20px 15px 40px;
		border-top: 1px solid #b1b4b6;
		border-bottom: 1px solid #b1b4b6;
	}

	/* The same blue as a selected row, while the settings are open in the panel. */
	.form-workspace__settings-row--open {
		background-color: #e8f1f8;
	}

	.form-workspace__settings-text {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	/* Pushed to the far right of the row, where the steps below have their Edit links. */
	.form-workspace__settings-edit {
		margin-left: auto;
		align-self: flex-start;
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
