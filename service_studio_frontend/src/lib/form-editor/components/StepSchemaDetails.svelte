<script lang="ts">
	import type {
		WorkingChoice,
		WorkingInput,
		WorkingState
	} from '$lib/schema/frontend/working-process';

	/*
		The schema values of an input, a message, a decision or an invoke, for the developer view. They are read only
		here. The values are shown as the schema holds them, so a developer setting up an API call or an assign can see
		the names these steps save and read.
	*/
	interface Props {
		state:
			WorkingInput | WorkingChoice | Extract<WorkingState, { state_type: 'output' | 'invoke' }>;
		// The words beside each way out of a decision, one for each rule and then one for the way taken when no rule
		// matches, the same as on its edit card.
		rowLabels?: string[];
		// Names the state a way out leads to, the same as the lists of choices name it.
		nameOf: (code: string | undefined) => string;
	}

	let { state, rowLabels = [], nameOf }: Props = $props();
</script>

<dl class="govuk-!-margin-0">
	{#if state.state_type === 'input'}
		{@const answer = state.schema}
		{@render item('Saves', state.assign)}
		{@render item('Kind of answer', answer.kind)}
		{#if 'options' in answer && answer.options}
			<!-- The value is what is saved and the label is what the person sees, so the label is set apart in grey. -->
			<dt class="govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-1">Options</dt>
			{#each answer.options as option (option.value)}
				<dd class="govuk-body govuk-!-margin-left-0 govuk-!-margin-bottom-1">
					<span class="schema-value">{JSON.stringify(option.value)}</span>
					<span class="secondary-text govuk-!-margin-left-2">{option.label}</span>
				</dd>
			{/each}
		{/if}
		{#if 'options_from' in answer && answer.options_from}
			{@render item('Options from', answer.options_from)}
		{/if}
	{:else if state.state_type === 'output'}
		{@render item('Channel', state.channel)}
		{#if state.template}
			{@render item('Template', state.template)}
		{/if}
		<dt class="govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-1">Params</dt>
		{#each Object.entries(state.params ?? {}) as [name, value] (name)}
			<dd class="govuk-body schema-value govuk-!-margin-left-0 govuk-!-margin-bottom-1">
				{name}: {JSON.stringify(value)}
			</dd>
		{:else}
			<dd class="govuk-body govuk-!-margin-left-0 govuk-!-margin-bottom-0">No params</dd>
		{/each}
	{:else if state.state_type === 'invoke'}
		{@render item('Process', state.process)}
		{#if state.assign}
			{@render item('Saves', state.assign)}
		{/if}
		{#if state.catch}
			<dt class="govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-1">Catch</dt>
			{#each state.catch as clause, index (index)}
				<dd class="govuk-body govuk-!-margin-left-0 govuk-!-margin-bottom-1">
					<span class="schema-value">{clause.on}</span>
					<span class="secondary-text govuk-!-margin-left-2">Goes to {nameOf(clause.next)}</span>
				</dd>
			{/each}
		{/if}
		<dt class="govuk-body govuk-!-font-weight-bold govuk-!-margin-top-4 govuk-!-margin-bottom-1">
			Input
		</dt>
		{#each Object.entries(state.input ?? {}) as [name, value] (name)}
			<dd class="govuk-body schema-value govuk-!-margin-left-0 govuk-!-margin-bottom-1">
				{name}: {JSON.stringify(value)}
			</dd>
		{:else}
			<dd class="govuk-body govuk-!-margin-left-0 govuk-!-margin-bottom-0">No input</dd>
		{/each}
	{:else}
		<!-- Each rule is shown as its condition, then where it leads. The last way out is taken when no rule matches. -->
		{#each state.rules as rule, index (index)}
			<!-- The rule sits on its own with space above and below, so it is not read as part of the heading or the line
				under it. -->
			<dt class="govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-2">
				{rowLabels[index]}
			</dt>
			<dd class="govuk-body govuk-!-margin-left-0 govuk-!-margin-bottom-4">
				<pre
					class="schema-value step-schema-details__rule govuk-!-margin-top-0 govuk-!-margin-bottom-2">{JSON.stringify(
						rule.when,
						null,
						2
					)}</pre>
				Goes to {nameOf(rule.next)}
			</dd>
		{/each}
		<dt class="govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-1">
			{rowLabels[state.rules.length]}
		</dt>
		<dd class="govuk-body govuk-!-margin-left-0 govuk-!-margin-bottom-0">
			When no rule matches, goes to {nameOf(state.default)}
		</dd>
	{/if}
</dl>

<!-- One value with its words above it. -->
{#snippet item(label: string, value: string)}
	<dt class="govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-1">{label}</dt>
	<dd class="govuk-body schema-value govuk-!-margin-left-0 govuk-!-margin-bottom-4">{value}</dd>
{/snippet}

<style>
	/* A rule is written with one key on each line, so its line breaks and indents are kept. A line still too long for
		the card wraps rather than widening it. */
	.step-schema-details__rule {
		white-space: pre-wrap;
	}
</style>
