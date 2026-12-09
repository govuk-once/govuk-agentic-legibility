<script lang="ts">
	import { describeDuration } from '$lib/process-graph/describe-value';
	import { stateTitle } from '$lib/process-graph/process-to-graph';
	import {
		durationFrom,
		durationInSeconds,
		timeUnits,
		type TimeUnit
	} from '$lib/schema/workflow/durations';
	import {
		longestWait,
		workflowSettingsFieldIds,
		type WorkflowSettings,
		type WorkflowSettingsField
	} from '$lib/schema/frontend/workflow-settings';
	import type { WorkingProcess } from '$lib/schema/frontend/working-process';

	/*
		The fields of the settings of the whole workflow: the time limit and tries every API call uses unless it sets
		its own, how long one run may last, and the version and id it is published with. The form around them reads them
		with workflowSettingsFrom and checks them with workflowSettingsProblems.
	*/
	interface Props {
		// The settings the form already holds, which fill the fields.
		saved: WorkflowSettings;
		// The version and id the workflow is published with when their fields are left empty, named in their hints.
		automaticVersion: string;
		automaticIdentifier: string;
		// The journey, so the line under the run timeout can say whether the run is long enough for its longest wait.
		process: WorkingProcess;
		// Finds the problem with a field, after the form was last sent, so it is shown beside the field.
		problemFor: (field: WorkflowSettingsField) => string | undefined;
	}

	let { saved, automaticVersion, automaticIdentifier, process, problemFor }: Props = $props();

	const fieldIds = workflowSettingsFieldIds;

	// The run timeout as it is typed, so the line under it can say straight away whether it is long enough.
	let runTimeout = $derived(saved.runTimeout);
	let runTimeoutUnit = $derived(saved.runTimeoutUnit);

	// The longest wait in the journey, described by what it waits for, and whether the run timeout covers it.
	const wait = $derived.by(() => {
		const found = longestWait(process);
		if (!found) return undefined;
		const state = process.states[found.code];
		const duration =
			state.state_type === 'wait' && typeof state.duration === 'string' ? state.duration : '';
		const runSeconds = /^\d+$/.test(runTimeout.trim())
			? durationInSeconds(durationFrom(Number(runTimeout), runTimeoutUnit))
			: 0;
		// A wait's title usually starts "Wait for", such as "Wait for the form to be processed". Those words are taken
		// off so the line reads "Long enough for the form to be processed" rather than naming the kind of step. A title
		// written another way is used as it is.
		const subject = stateTitle(state, found.code).replace(/^wait for\s+/i, '');
		return {
			subject,
			length: describeDuration(duration),
			enough: (runSeconds ?? 0) >= found.seconds
		};
	});
</script>

{#snippet errorMessage(field: WorkflowSettingsField)}
	{@const problem = problemFor(field)}
	{#if problem}
		<p id="{fieldIds[field]}-error" class="govuk-error-message">
			<span class="govuk-visually-hidden">Error:</span>
			{problem}
		</p>
	{/if}
{/snippet}

<!-- A number of a fixed unit, with the unit written after the field as a hint, as in the design. The unit is part of
	the field's description, so a screen reader hears it after the label. Its error is shown above the whole group, as
	in the GOV.UK date input, so the fields stay in line when one of them has a problem. -->
{#snippet numberField(field: WorkflowSettingsField, label: string, unit: string)}
	{@const problem = problemFor(field)}
	<div>
		<label class="govuk-label govuk-label--s" for={fieldIds[field]}>{label}</label>
		<div class="workflow-settings-fields__row">
			<input
				class="govuk-input govuk-input--width-3"
				class:govuk-input--error={problem}
				id={fieldIds[field]}
				name={fieldIds[field]}
				type="text"
				inputmode="numeric"
				spellcheck="false"
				aria-describedby="{fieldIds[field]}-unit{problem ? ` ${fieldIds[field]}-error` : ''}"
				value={saved[field]}
			/>
			<span class="govuk-hint govuk-!-margin-bottom-0" id="{fieldIds[field]}-unit">{unit}</span>
		</div>
	</div>
{/snippet}

<!-- The three API call fields are one group. The red line and the error messages belong to the group, so a problem
	with one field does not move the others. -->
<div
	class="govuk-form-group govuk-!-margin-bottom-0"
	class:govuk-form-group--error={problemFor('callTimeout') ||
		problemFor('attempts') ||
		problemFor('pauseBetween')}
>
	<fieldset class="govuk-fieldset" aria-describedby="api-call-defaults-hint">
		<legend class="govuk-fieldset__legend govuk-fieldset__legend--s">
			API Call defaults
			<span class="schema-value secondary-text govuk-!-font-weight-regular govuk-!-margin-left-2">
				defaults.api_call
			</span>
		</legend>
		<div class="govuk-hint" id="api-call-defaults-hint">
			Every API Call step uses these unless that step sets its own.
		</div>
		{@render errorMessage('callTimeout')}
		{@render errorMessage('attempts')}
		{@render errorMessage('pauseBetween')}
		<div class="workflow-settings-fields__columns">
			{@render numberField('callTimeout', 'Timeout', 'seconds')}
			{@render numberField('attempts', 'Attempts', 'times')}
			{@render numberField('pauseBetween', 'Pause between', 'seconds')}
		</div>
	</fieldset>
</div>

<!-- The line sits on a wrapper and not on the fieldset, because a fieldset draws its legend across its own top
	border. -->
<div class="edit-card-section workflow-settings-fields__section">
	<div
		class="govuk-form-group govuk-!-margin-bottom-0"
		class:govuk-form-group--error={problemFor('runTimeout')}
	>
		<fieldset class="govuk-fieldset" aria-describedby="run-timeout-hint">
			<legend class="govuk-fieldset__legend govuk-fieldset__legend--s">
				Run timeout
				<span class="schema-value secondary-text govuk-!-font-weight-regular govuk-!-margin-left-2">
					executor.run_timeout
				</span>
			</legend>
			<div class="govuk-hint" id="run-timeout-hint">
				How long a whole executed journey may last.
			</div>
			{@render errorMessage('runTimeout')}
			<div class="workflow-settings-fields__row">
				<label class="govuk-visually-hidden" for={fieldIds.runTimeout}>Run timeout</label>
				<input
					class="govuk-input govuk-input--width-3"
					class:govuk-input--error={problemFor('runTimeout')}
					id={fieldIds.runTimeout}
					name={fieldIds.runTimeout}
					type="text"
					inputmode="numeric"
					spellcheck="false"
					aria-describedby={problemFor('runTimeout') ? `${fieldIds.runTimeout}-error` : undefined}
					value={saved.runTimeout}
					oninput={(event) => (runTimeout = event.currentTarget.value)}
				/>
				<label class="govuk-visually-hidden" for={fieldIds.runTimeoutUnit}>
					Unit of the run timeout
				</label>
				<select
					class="govuk-select workflow-settings-fields__unit"
					id={fieldIds.runTimeoutUnit}
					name={fieldIds.runTimeoutUnit}
					value={saved.runTimeoutUnit}
					onchange={(event) => (runTimeoutUnit = event.currentTarget.value as TimeUnit)}
				>
					{#each timeUnits as { unit } (unit)}
						<option value={unit}>{unit}</option>
					{/each}
				</select>
			</div>
			{#if wait}
				<p
					class="govuk-body govuk-!-margin-top-2 govuk-!-margin-bottom-0 {wait.enough
						? 'status-text-done'
						: 'status-text-problem'}"
				>
					{wait.enough ? 'Long enough for' : 'Too short for'}
					{wait.subject}, which waits {wait.length}.
				</p>
			{/if}
		</fieldset>
	</div>
</div>

<!-- A text field that may be left empty, with the key it is kept under in the manifest after its label, and a hint
	that says what is published when it is empty. -->
{#snippet optionalField(field: WorkflowSettingsField, label: string, key: string, hint: string)}
	{@const problem = problemFor(field)}
	<div class="govuk-form-group govuk-!-margin-bottom-0" class:govuk-form-group--error={problem}>
		<label class="govuk-label govuk-label--s" for={fieldIds[field]}>
			{label}
			<span class="schema-value secondary-text govuk-!-font-weight-regular govuk-!-margin-left-2">
				{key}
			</span>
		</label>
		<div class="govuk-hint" id="{fieldIds[field]}-hint">{hint}</div>
		{@render errorMessage(field)}
		<input
			class="govuk-input"
			class:govuk-input--error={problem}
			id={fieldIds[field]}
			name={fieldIds[field]}
			type="text"
			spellcheck="false"
			aria-describedby="{fieldIds[field]}-hint{problem ? ` ${fieldIds[field]}-error` : ''}"
			value={saved[field]}
		/>
	</div>
{/snippet}

<!-- The version and the id sit side by side, as each is short and they are often changed together. -->
<div class="edit-card-section workflow-settings-fields__section workflow-settings-fields__pair">
	{@render optionalField(
		'version',
		'Versioning',
		'version',
		`Leave empty to publish ${automaticVersion}.`
	)}
	{@render optionalField(
		'identifier',
		'Identifier',
		'id',
		`Leave empty to keep ${automaticIdentifier}.`
	)}
</div>

<style>
	/* Fields that belong together sit side by side, and wrap onto a new line on a narrow screen. */
	.workflow-settings-fields__row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}

	/* The three API call fields sit in three equal columns with a wide gap between them, as in the design. The
		columns keep their width when a field shows an error, so its message and red border stay inside its own column
		and the other fields do not move. */
	.workflow-settings-fields__columns {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		align-items: start;
		gap: 30px;
	}

	/* The second part starts below the first, with the grey line between them and the same space either side of it
		as the line above the buttons. */
	.workflow-settings-fields__section {
		margin-top: 20px;
		padding-top: 20px;
	}

	/* Two equal columns, so an error under one field does not move the other. Each column is as tall as the taller
		one, and its input is pushed to the bottom, so the inputs stay in line when one hint wraps onto more lines. */
	.workflow-settings-fields__pair {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 30px;
	}

	.workflow-settings-fields__pair .govuk-form-group {
		display: flex;
		flex-direction: column;
	}

	.workflow-settings-fields__pair .govuk-input {
		margin-top: auto;
	}

	/* An id is one long word with no spaces, so it is allowed to break anywhere rather than run past its column. */
	.workflow-settings-fields__pair .govuk-hint {
		overflow-wrap: anywhere;
	}

	/* .govuk-select has no width of its own and stretches across the column, so it is sized to its longest unit. */
	.workflow-settings-fields__unit {
		width: auto;
		min-width: 120px;
	}
</style>
