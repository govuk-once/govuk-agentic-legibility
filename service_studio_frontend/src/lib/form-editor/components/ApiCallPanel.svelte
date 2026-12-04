<script lang="ts">
	import type { WorkingApiCall, WorkingState } from '$lib/schema/frontend/working-process';
	import { isUnconnectedApiCall } from '$lib/schema/frontend/placeholders';
	import { usesEndpoint, type FlexEndpoint } from '$lib/form-editor/flex-connections';
	import { placeholderEndpoints } from '$lib/form-editor/placeholder-endpoints';	import ApiCallValues from '$lib/form-editor/components/ApiCallValues.svelte';
	import EndpointList from '$lib/form-editor/components/EndpointList.svelte';

	/*
		The developer view panel of an API call step. A call that is not connected to Flex yet shows the search and the
		list of endpoints, and a connected call shows its values with a way back to the list. The search and the
		department filter can be used but do not change the list yet. They work once the real Flex list is connected.
	*/
	interface Props {
		code: string;
		title: string;
		call: WorkingApiCall;
		// The names the journey saves values under, which the names read by the body are checked against.
		saved: Set<string>;
		// Connects the call to the endpoint selected in the list straight away, before its values are applied.
		onSelectEndpoint: (endpoint: FlexEndpoint) => void;
		// Saves the step with its checked values and marks it as checked.
		onchecked: (state: WorkingState) => void;
		// Closes the panel without saving.
		oncancel: () => void;
	}

	let { code, title, call, saved, onSelectEndpoint, onchecked, oncancel }: Props = $props();

	// Whether a connected call is showing the list because "Find a different endpoint" was chosen. The panel is made
	// afresh for each step, so this never carries over to another call.
	let findingEndpoint = $state(false);

	/**
	 * Connects the call to the selected endpoint and goes back to the call's values, so they can be checked.
	 */
	function select(endpoint: FlexEndpoint) {
		onSelectEndpoint(endpoint);
		findingEndpoint = false;
	}
</script>

{#if isUnconnectedApiCall(call) || findingEndpoint}
	<div class="govuk-form-group flex-connection-panel">
		<label class="govuk-label govuk-label--s" for="endpoint-search">Connect to Flex</label>
		<div class="govuk-hint" id="endpoint-search-hint">Search by name or URL.</div>
		<span class="gem-c-input__search-icon" aria-hidden="true"></span>
		<input
			class="govuk-input gem-c-input--search-icon govuk-!-margin-bottom-0"
			id="endpoint-search"
			type="search"
			aria-describedby="endpoint-search-hint"
		/>
	</div>

	<div class="govuk-form-group">
		<label class="govuk-label govuk-label--s" for="endpoint-department">Department</label>
		<select class="govuk-select" id="endpoint-department">
			<option>All</option>
			<option>MMO</option>
			<option>DVLA</option>
			<option>DWP</option>
			<option>HMRC</option>
		</select>
	</div>

	<EndpointList selected={placeholderEndpoints.find((endpoint) => usesEndpoint(call, endpoint))} onSelect={select} />

	<p class="govuk-body govuk-!-margin-top-6 govuk-!-margin-bottom-0">
		<button class="govuk-link" type="button" onclick={oncancel}>
			Cancel<span class="govuk-visually-hidden">: {title}</span>
		</button>
	</p>
{:else}
	<ApiCallValues
		{code}
		{title}
		state={call}
		{saved}
		submitLabel="Apply changes"
		onChooseEndpoint={() => (findingEndpoint = true)}
		{onchecked}
		{oncancel}
	/>
{/if}
