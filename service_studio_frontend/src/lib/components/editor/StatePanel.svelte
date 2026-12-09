<script lang="ts">
	import type { ContextItem } from '$lib/components/edit-cards/context';
	import ApiCallPanel from '$lib/components/developer/ApiCallPanel.svelte';
	import AssignValues from '$lib/components/developer/AssignValues.svelte';
	import DeveloperPanel from '$lib/components/developer/DeveloperPanel.svelte';
	import StepSchemaDetails from '$lib/components/developer/StepSchemaDetails.svelte';
	import WaitValues from '$lib/components/developer/WaitValues.svelte';
	import DecisionEditCard from '$lib/components/edit-cards/DecisionEditCard.svelte';
	import ReadOnlyStateCard from '$lib/components/edit-cards/ReadOnlyStateCard.svelte';
	import StateEditCard from '$lib/components/edit-cards/StateEditCard.svelte';
	import type { EditorView } from '$lib/components/editor/ViewToggle.svelte';
	import { wayOutLabels } from '$lib/editor/decision-rows';
	import { callWithEndpoint } from '$lib/editor/flex-connections';
	import { developerStateTypes, isEditableState } from '$lib/editor/state-access';
	import { stateHeading, stateOutlineColours } from '$lib/editor/state-labels';
	import { stateTitle } from '$lib/process-graph/process-to-graph';
	import type { StateRow, TargetOption } from '$lib/process-graph/state-rows';
	import { answersTested, inputBefore, stateBefore } from '$lib/schema/frontend/choice-answers';
	import type {
		WorkingChoice,
		WorkingProcess,
		WorkingState
	} from '$lib/schema/frontend/working-process';

	/*
		Chooses what the panel on the right shows for a state. In the developer view a step a developer sets up opens a
		panel where its values are changed, and an input, a message or a decision opens a read only card of its schema
		values, because those are edited in the graph. An invoke is a developer step, but its values connect two processes
		and are not edited yet, so it opens the read only card too. On the graph a developer step opens a card that only
		names it.
	*/

	interface Props {
		process: WorkingProcess;
		code: string;
		state: WorkingState;
		view: EditorView;
		// The steps that are shown, for the number and title on the edit card.
		rows: StateRow[];
		// Every state a step could continue to, named for the list of choices.
		targets: TargetOption[];
		// The names the process can read values from, so a wait or an API call is checked against them.
		saved: Set<string>;
		// The context added for the agent on this step, and the call that records a change to it.
		contextItems: ContextItem[];
		onContextChange: (items: ContextItem[]) => void;
		// Applies the changed state and closes the panel. The second value is true when the person chose that the step
		// ends the journey.
		onApply: (updated: WorkingState, endsJourney?: boolean) => void;
		// Changes the state and leaves the panel open, so the values the change filled in can be edited.
		onReplace: (updated: WorkingState) => void;
		onClose: () => void;
		onRemove: () => void;
	}

	let {
		process,
		code,
		state,
		view,
		rows,
		targets,
		saved,
		contextItems,
		onContextChange,
		onApply,
		onReplace,
		onClose,
		onRemove
	}: Props = $props();

	const title = $derived(stateTitle(state, code));
	// A decision has a row with no number.
	const row = $derived(rows.find((each) => each.stateId === code));
	const otherTargets = $derived(targets.filter((target) => target.stateId !== code));

	/**
	 * Names each way out of a decision, for its edit card and its read only card in the developer view. A decision that
	 * follows a developer step, such as an API call, has its ways out named by their rules, because they test what
	 * that step saved and not an answer.
	 */
	function decisionLabels(choice: WorkingChoice): string[] {
		const found = stateBefore(process, code);
		const afterDeveloperStep =
			found !== undefined && developerStateTypes.includes(found.state.state_type);
		return wayOutLabels(choice, inputBefore(process, code)?.input, afterDeveloperStep);
	}

	/**
	 * Names the state a way out leads to, the same as the lists of choices name it.
	 */
	function nameOf(target: string | undefined): string {
		return target === undefined
			? 'Nothing yet'
			: (targets.find((option) => option.stateId === target)?.label ?? target);
	}
</script>

{#if view === 'developer' && (state.state_type === 'input' || state.state_type === 'output' || state.state_type === 'choice' || state.state_type === 'invoke')}
	<ReadOnlyStateCard currentState={state} {title} {onClose}>
		<StepSchemaDetails
			{state}
			rowLabels={state.state_type === 'choice' ? decisionLabels(state) : undefined}
			{nameOf}
		/>
	</ReadOnlyStateCard>
{:else if (state.state_type === 'input' || state.state_type === 'output') && row?.number !== undefined}
	<StateEditCard
		currentState={state}
		number={row.number}
		title={row.title}
		targets={otherTargets}
		testedAnswers={state.state_type === 'input' ? answersTested(process, state) : new Set()}
		{contextItems}
		{onContextChange}
		{onApply}
		onCancel={onClose}
		{onRemove}
	/>
{:else if state.state_type === 'choice'}
	<DecisionEditCard
		currentState={state}
		{title}
		rowLabels={decisionLabels(state)}
		targets={otherTargets}
		{onApply}
		onCancel={onClose}
		{onRemove}
	/>
{:else if view === 'developer' && developerStateTypes.includes(state.state_type)}
	<DeveloperPanel {...stateHeading(state)} {title}>
		{#if state.state_type === 'wait'}
			<WaitValues {title} {state} {saved} onapply={onApply} oncancel={onClose} />
		{:else if state.state_type === 'assign'}
			<AssignValues {title} {state} onapply={onApply} oncancel={onClose} />
		{:else if state.state_type === 'api_call'}
			{@const call = state}
			<ApiCallPanel
				{title}
				{call}
				{saved}
				onSelectEndpoint={(endpoint) => onReplace(callWithEndpoint(call, endpoint))}
				onapply={onApply}
				oncancel={onClose}
			/>
		{/if}
	</DeveloperPanel>
{:else if !isEditableState(state)}
	<ReadOnlyStateCard currentState={state} {title} {onClose}>
		<!-- The line down the left is the colour of the state's box on the graph. -->
		<div
			class="govuk-inset-text govuk-!-margin-top-0 govuk-!-margin-bottom-0"
			style:border-left-color={stateOutlineColours[state.state_type]}
		>
			This step is configured in developer view.
		</div>
	</ReadOnlyStateCard>
{/if}
