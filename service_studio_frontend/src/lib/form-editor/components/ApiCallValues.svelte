<script lang="ts">
	import { resolve } from '$app/paths';
	import type { WorkingApiCall, WorkingState } from '$lib/schema/frontend/working-process';
	import { apiCallFields, apiCallMethods, apiCallValuesOf, apiCallWithValues, replyPathExample, savedAnswerExample, type ApiCallValues } from '$lib/form-editor/step-values/api-call-values';
	import FieldError from '$lib/form-editor/components/FieldError.svelte';
	import StepValuesForm from '$lib/form-editor/components/StepValuesForm.svelte';
	import TechReviewButtons from '$lib/form-editor/components/TechReviewButtons.svelte';

	/*
		The panel of an API call step: the Flex endpoint it is connected to, where it sends the request, what it sends,
		and where it saves the reply. What the call captures from the reply is kept as it is and not shown here. The fields run
		down one column in the order of the design: the url, the method beside the service, the body, then where the
		reply is saved.
	*/
	interface Props {
		code: string;
		title: string;
		state: WorkingApiCall;
		// The names the journey saves values under, which the names read by the body are checked against.
		saved: Set<string>;
		// The words on the button, which the developer view changes to say it applies the changes.
		submitLabel?: string;
		// Shows the list of endpoints in the same panel, which is how the developer view changes the endpoint. Without
		// it, the link goes to the technical review page that finds an endpoint.
		onChooseEndpoint?: () => void;
		// Saves the step with its checked values and marks it as checked.
		onchecked: (state: WorkingState) => void;
		// Closes the panel without saving.
		oncancel: () => void;
	}

	let { code, title, state, saved, submitLabel, onChooseEndpoint, onchecked, oncancel }: Props = $props();

	const values = $derived(apiCallValuesOf(state));
	// A saved answer from this call's own body, which the hint under the body uses as its example.
	const example = $derived(savedAnswerExample(state.body));

	/**
	 * Reads the typed values into the call and saves it when they pass their checks.
	 */
	function mark(fields: FormData) {
		const read = (field: keyof ApiCallValues) => String(fields.get(field) ?? '');
		const result = apiCallWithValues(
			state,
			{
				url: read('url'),
				method: read('method'),
				service: read('service'),
				assign: read('assign'),
				body: read('body')
			},
			saved
		);
		if (!result.ok) return result.problems;
		onchecked(result.state);
		return [];
	}
</script>

<StepValuesForm {title} {submitLabel} onmark={mark} {oncancel}>
	{#snippet children(problemFor)}
		<div class="flex-connection-panel api-call-values__connected govuk-!-margin-bottom-6">
			<span class="api-call-values__connected-mark" aria-hidden="true"></span>
			<p class="govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-0">Connected to Flex</p>
			<!-- The link is pushed to the right of the banner, as in the design. -->
			<p class="govuk-body govuk-!-margin-bottom-0 api-call-values__find-endpoint">
				{#if onChooseEndpoint}
					<button class="govuk-link" type="button" onclick={onChooseEndpoint}>Find a different endpoint</button>
				{:else}
					<a class="govuk-link" href={resolve('/tech-review/form/(steps)/flex/[step]', { step: code })}>Find a different endpoint</a>
				{/if}
			</p>
		</div>

		<div class="govuk-form-group" class:govuk-form-group--error={problemFor(apiCallFields.url)}>
			<label class="govuk-label govuk-label--s" for={apiCallFields.url}>Url</label>
			<FieldError field={apiCallFields.url} message={problemFor(apiCallFields.url)} />
			<input
				class="govuk-input schema-value"
				class:govuk-input--error={problemFor(apiCallFields.url)}
				id={apiCallFields.url}
				name="url"
				type="text"
				spellcheck="false"
				aria-describedby={problemFor(apiCallFields.url) ? `${apiCallFields.url}-error` : undefined}
				value={values.url}
			/>
		</div>

		<!-- The method and the service sit side by side, as in the design. The method is set by the Flex endpoint, so
			the other methods are greyed out and cannot be picked. -->
		<div class="api-call-values__row">
			<div class="govuk-form-group">
				<TechReviewButtons
					legend="Method"
					note="filled from Flex"
					id={apiCallFields.method}
					name="method"
					options={apiCallMethods.map((method) => ({ value: method, label: method, disabled: method !== values.method }))}
					value={values.method}
				/>
			</div>

			<div class="govuk-form-group" class:govuk-form-group--error={problemFor(apiCallFields.service)}>
				<label class="govuk-label govuk-label--s" for={apiCallFields.service}>Service</label>
				<FieldError field={apiCallFields.service} message={problemFor(apiCallFields.service)} />
				<input
					class="govuk-input govuk-input--width-10 schema-value"
					class:govuk-input--error={problemFor(apiCallFields.service)}
					id={apiCallFields.service}
					name="service"
					type="text"
					spellcheck="false"
					aria-describedby={problemFor(apiCallFields.service) ? `${apiCallFields.service}-error` : undefined}
					value={values.service}
				/>
			</div>
		</div>

		<div class="govuk-form-group" class:govuk-form-group--error={problemFor(apiCallFields.body)}>
			<label class="govuk-label govuk-label--s" for={apiCallFields.body}>Body</label>
			<div class="govuk-hint" id="api-call-body-hint">
				{#if example}
					Values written as {example.value} are saved answers from earlier steps.
				{:else}
					Values written with "$" and a name are saved answers from earlier steps.
				{/if}
				Leave it empty when the call sends no body.
			</div>
			<FieldError field={apiCallFields.body} message={problemFor(apiCallFields.body)} />
			<textarea
				class="govuk-textarea schema-value govuk-!-margin-bottom-0 api-call-values__body"
				class:govuk-textarea--error={problemFor(apiCallFields.body)}
				id={apiCallFields.body}
				name="body"
				rows="10"
				spellcheck="false"
				aria-describedby="api-call-body-hint{problemFor(apiCallFields.body) ? ` ${apiCallFields.body}-error` : ''}"
				value={values.body}
			></textarea>
		</div>

		<div class="govuk-form-group govuk-!-margin-bottom-0" class:govuk-form-group--error={problemFor(apiCallFields.assign)}>
			<label class="govuk-label govuk-label--s" for={apiCallFields.assign}>
				Save the whole reply as
				<span class="schema-value secondary-text govuk-!-font-weight-regular govuk-!-margin-left-2">assign</span>
			</label>
			<div class="govuk-hint" id="api-call-reply-hint">
				Later steps read the reply through this name, for example {replyPathExample(state)}.
			</div>
			<FieldError field={apiCallFields.assign} message={problemFor(apiCallFields.assign)} />
			<input
				class="govuk-input govuk-input--width-20 schema-value"
				class:govuk-input--error={problemFor(apiCallFields.assign)}
				id={apiCallFields.assign}
				name="assign"
				type="text"
				spellcheck="false"
				aria-describedby="api-call-reply-hint{problemFor(apiCallFields.assign) ? ` ${apiCallFields.assign}-error` : ''}"
				value={values.assign}
			/>
		</div>
	{/snippet}
</StepValuesForm>

<style>
	/* The banner reads along one line, with its link pushed to the right. It wraps only on a narrow screen. */
	.api-call-values__connected {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 5px 10px;
	}

	/* A small teal square that marks the call as connected, as in the design. */
	.api-call-values__connected-mark {
		flex-shrink: 0;
		width: 10px;
		height: 10px;
		background-color: #28a197;
	}

	.api-call-values__find-endpoint {
		margin-left: auto;
	}

	/* Fields that belong together sit side by side with a wide gap, and wrap onto a new line on a narrow screen. */
	.api-call-values__row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 0 30px;
	}

	/* The body is filled in from the Flex endpoint, so it is set on grey, as in the design. It can still be changed. */
	.api-call-values__body {
		background-color: #f3f2f1;
	}
</style>
