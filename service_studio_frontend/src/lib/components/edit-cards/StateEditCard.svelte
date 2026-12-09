<script lang="ts">
	import { untrack } from 'svelte';
	import RemoveStepConfirm from '$lib/components/edit-cards/RemoveStepConfirm.svelte';
	import StateContext from '$lib/components/edit-cards/StateContext.svelte';
	import type { ContextItem } from '$lib/components/edit-cards/context';
	import EditCardHeader from '$lib/components/edit-cards/EditCardHeader.svelte';
	import { stateHeading } from '$lib/editor/state-labels';
	import ModuleNote from '$lib/components/modules/ModuleNote.svelte';
	import { isInModule } from '$lib/modules/module-group';
	import {
		answerFormatOf,
		answerFormats,
		formatsFor,
		isAnswerFormatKey,
		withAnswerFormat
	} from '$lib/modules/answer-formats';
	import type { TargetOption } from '$lib/process-graph/state-rows';
	import { editableOptions, newOption, withOptions } from '$lib/schema/frontend/answer-options';
	import {
		descriptionOf,
		endsTheJourney,
		nothingYet,
		textOf,
		withNextChoice,
		withText,
		withTitleAndDescription
	} from '$lib/schema/frontend/edit-state';
	import type { WorkingState } from '$lib/schema/frontend/working-process';

	interface Props {
		// The input or message as it is now. The card starts from it and only changes a copy.
		currentState: Extract<WorkingState, { state_type: 'input' | 'output' }>;
		// The number and the title the step has on the graph. They are only read out to a screen
		// reader, because the title field below already shows the title.
		number: number;
		title: string;
		// Every other state this step could continue to, named for the list of choices.
		targets: TargetOption[];
		// The answers to this input that decisions still test, so a new option is never given one of them.
		testedAnswers: Set<unknown>;
		// Context added for the agent on this step. It is held by the page and changed straight away when added or
		// removed, not by Apply changes, because it is not part of the step.
		contextItems: ContextItem[];
		onContextChange: (items: ContextItem[]) => void;
		// Called with the changed state when the person applies. The second value is true when they chose that the
		// step ends the journey, which needs a new end that only the owner of the process can add.
		onApply: (updated: WorkingState, endsJourney: boolean) => void;
		onCancel: () => void;
		onRemove: () => void;
	}

	let {
		currentState,
		number,
		title,
		targets,
		testedAnswers,
		contextItems,
		onContextChange,
		onApply,
		onCancel,
		onRemove
	}: Props = $props();

	// Makes the id of each field unique, so the labels stay correct if two cards are ever on the page.
	const fieldId = $props.id();

	// The words field is named after what it holds: the question an input asks, or the message an output shows.
	const isInput = $derived(currentState.state_type === 'input');
	const wordsLabel = $derived(isInput ? 'Question' : 'Message');
	// A message is usually longer than a question, so its box is drawn deeper.
	const wordsRows = $derived(isInput ? 3 : 5);

	// What the person is typing. It is held here, and not in the journey being edited, until they choose Apply changes.
	// The card is shown afresh for each step, so it only needs the values the step had when it opened.
	let draftTitle = $state(untrack(() => currentState.name ?? ''));
	let draftWords = $state(untrack(() => textOf(currentState)));
	let draftNext = $state(untrack(() => currentState.next ?? nothingYet));
	// The options of an input where the person chooses, copied so each label can be typed into. An input with no
	// options to change has none, and the options are not shown.
	let draftOptions = $state(
		untrack(() => editableOptions(currentState)?.map((option) => ({ ...option })))
	);
	// The values a new option cannot have. An option removed on this card is still in the journey until the changes are
	// applied, so its value is kept too.
	const reservedValues = $derived(
		new Set([...testedAnswers, ...(editableOptions(currentState) ?? []).map(({ value }) => value)])
	);

	// The formats the module this input came from offers for its answer, and the one chosen. No format is held as an
	// empty value, which is the first choice in the list.
	const formats = untrack(() => formatsFor(currentState));
	let draftFormat = $state(untrack(() => answerFormatOf(currentState) ?? ''));

	// Removing asks first, in place of the buttons, so one stray click does not lose a step. A step that came in with
	// a module takes the whole module with it, so the buttons say module.
	let confirmingRemoval = $state(false);
	const removeNoun = $derived(isInModule(currentState) ? 'module' : 'step');

	/**
	 * Builds the changed step from what was typed and hands it over. Closing the card is left to the page, because
	 * the page holds which step is open.
	 */
	function applyChanges() {
		// The description and the hint are not edited on the card, so the description is passed back as it was and
		// the hint is left untouched. Both stay in the journey as they were generated or loaded.
		const titled = withTitleAndDescription(
			withText(currentState, draftWords),
			draftTitle,
			descriptionOf(currentState)
		);
		const optioned = draftOptions ? withOptions(titled, draftOptions) : titled;
		const formatted =
			formats.length > 0
				? withAnswerFormat(optioned, isAnswerFormatKey(draftFormat) ? draftFormat : undefined)
				: optioned;
		onApply(withNextChoice(formatted, draftNext), draftNext === endsTheJourney);
	}
</script>

<div class="state-edit-card" role="group" aria-label="Step {number}: {title}, editing">
	<div class="state-edit-card__header">
		<EditCardHeader {...stateHeading(currentState)} />
	</div>

	<form
		class="state-edit-card__form"
		onsubmit={(event) => {
			event.preventDefault();
			applyChanges();
		}}
	>
		<div class="govuk-form-group state-edit-card__form-group">
			<label class="govuk-label govuk-label--s" for="{fieldId}-title">Title</label>
			<input
				class="govuk-input"
				id="{fieldId}-title"
				name="title"
				type="text"
				bind:value={draftTitle}
			/>
		</div>

		<div class="govuk-form-group state-edit-card__form-group edit-card-section">
			<label class="govuk-label govuk-label--s" for="{fieldId}-words">{wordsLabel}</label>
			<textarea
				class="govuk-textarea govuk-!-margin-bottom-0"
				id="{fieldId}-words"
				name="words"
				rows={wordsRows}
				required
				bind:value={draftWords}></textarea>
		</div>

		{#if formats.length > 0}
			<div class="govuk-form-group state-edit-card__form-group edit-card-section">
				<label class="govuk-label govuk-label--s" for="{fieldId}-format">Answer format</label>
				<div id="{fieldId}-format-hint" class="govuk-hint govuk-!-margin-bottom-1">
					The answer is checked against this format
				</div>
				<select
					class="govuk-select"
					id="{fieldId}-format"
					name="format"
					aria-describedby="{fieldId}-format-hint"
					bind:value={draftFormat}
				>
					<option value="">None</option>
					{#each formats as format (format)}
						<option value={format}>{answerFormats[format].label}</option>
					{/each}
				</select>
			</div>
		{/if}

		{#if draftOptions}
			<!-- Each option is typed in its own field. Its value was made when it was added and is not shown, because a
				decision tests the value and it must not change while the words are edited. -->
			<fieldset class="govuk-fieldset state-edit-card__form-group edit-card-section">
				<legend class="govuk-fieldset__legend govuk-fieldset__legend--s">Options</legend>
				<ul class="state-edit-card__options">
					{#each draftOptions as option, index (option.value)}
						<li class="state-edit-card__option">
							<label class="govuk-label govuk-visually-hidden" for="{fieldId}-option-{index}">
								Option {index + 1}
							</label>
							<input
								class="govuk-input"
								id="{fieldId}-option-{index}"
								name="option-{index}"
								type="text"
								required
								bind:value={option.label}
							/>
							{#if draftOptions.length > 1}
								<button
									type="button"
									class="govuk-link govuk-body-s govuk-!-margin-bottom-0 state-edit-card__remove"
									onclick={() => draftOptions?.splice(index, 1)}
								>
									Remove<span class="govuk-visually-hidden"> option {index + 1}</span>
								</button>
							{/if}
						</li>
					{/each}
				</ul>
				<button
					type="button"
					class="govuk-button govuk-button--secondary govuk-!-margin-bottom-0"
					onclick={() => draftOptions?.push(newOption(draftOptions, reservedValues))}
				>
					+ Add option
				</button>
			</fieldset>
		{/if}

		<div class="govuk-form-group state-edit-card__form-group edit-card-section">
			<label class="govuk-label govuk-label--s" for="{fieldId}-continues-to">Continues to</label>
			<select
				class="govuk-select"
				id="{fieldId}-continues-to"
				name="continues-to"
				bind:value={draftNext}
			>
				<option value={nothingYet}>Nothing yet</option>
				<option value={endsTheJourney}>Ends the journey</option>
				{#each targets as target (target.stateId)}
					<option value={target.stateId}>{target.label}</option>
				{/each}
			</select>
		</div>

		<!-- The last field, after the step's own details and its route, because it adds to the step rather than
			changing it. -->
		<div class="edit-card-section">
			<StateContext items={contextItems} onChange={onContextChange} />
		</div>

		<!-- The module note sits straight above the buttons, because it warns what Remove will take with it. -->
		<div class="state-edit-card__footer edit-card-section">
			<ModuleNote {currentState} />
			{#if confirmingRemoval}
				<RemoveStepConfirm
					noun={removeNoun}
					{onRemove}
					onCancel={() => (confirmingRemoval = false)}
				/>
			{:else}
				<div class="state-edit-card__actions">
					<button class="govuk-button state-edit-card__apply" type="submit">Apply changes</button>
					<button
						type="button"
						class="govuk-link govuk-body-s govuk-!-margin-bottom-0"
						onclick={onCancel}
					>
						Cancel
					</button>
					<button
						type="button"
						class="govuk-link govuk-body-s govuk-!-margin-bottom-0 state-edit-card__remove"
						onclick={() => (confirmingRemoval = true)}
					>
						Remove {removeNoun}
					</button>
				</div>
			{/if}
		</div>
	</form>
</div>

<style>
	.state-edit-card {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
		background-color: #ffffff;
		font-family: 'GDS Transport', arial, sans-serif;
	}

	/* No padding below, because the form under it starts with its own. */
	.state-edit-card__header {
		padding: 15px 15px 0;
	}

	.state-edit-card__form {
		flex: 1 1 auto;
		min-width: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 15px;
		padding: 15px;
	}

	.state-edit-card__form-group {
		min-width: 0;
		margin-bottom: 0;
	}

	/* .govuk-select has no width rule of its own the way .govuk-input does, so left alone it sizes to its
		longest option instead of filling the field the way every other control in this form does. */
	.state-edit-card__form-group .govuk-select {
		width: 100%;
	}

	/* The list has no bullets or indent. It does not use govuk-list for this, because that sets the text inside to
		19px, and the Remove link beside each option would then be larger than the other links on the card. */
	.state-edit-card__options {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-top: 0;
		margin-bottom: 15px;
		padding-left: 0;
		list-style: none;
	}

	.state-edit-card__option {
		display: flex;
		align-items: center;
		gap: 15px;
		margin-bottom: 0;
	}

	/* Holds the module note that warns what Remove takes with it, and the buttons or the question that takes their
		place. */
	.state-edit-card__footer {
		display: flex;
		flex-direction: column;
		gap: 15px;
	}

	.state-edit-card__actions {
		display: flex;
		align-items: center;
		gap: 20px;
	}

	.state-edit-card__apply {
		margin-bottom: 0;
	}

	.state-edit-card__remove {
		color: #d4351c;
	}

	@media (max-width: 640px) {
		.state-edit-card__actions {
			align-items: flex-start;
			flex-wrap: wrap;
		}
	}
</style>
