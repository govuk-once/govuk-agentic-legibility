<script lang="ts">
	import ModuleIcon, { type ModuleIconName } from '$lib/components/modules/ModuleIcon.svelte';

	/*
		The top of an edit card or a side panel: an icon in a grey square and a label beside it, such as Input for a
		state or Workflow settings for the settings of the whole workflow. A state's card works out both with
		stateHeading, so a state added with a module shows the module's icon and is always labelled with its kind. A
		side panel can add the title of what it edits after the label, such as API Call submit form.
	*/
	interface Props {
		// A kind of state with no basic shape, such as an API call, has no icon, so only its label is shown.
		icon?: ModuleIconName;
		label: string;
		title?: string;
	}

	let { icon, label, title }: Props = $props();

	// The label is left out when the title already starts with it, such as a wait step called "Wait for the form to be
	// processed", so the heading does not say the same word twice.
	const showsLabel = $derived(!title?.toLowerCase().startsWith(label.toLowerCase()));

	// The heading reads as one phrase, such as "API Call check submission", so a title that follows the label is written
	// in lower case. Titles in the schema are often written with a capital on every word, such as "Append Answer".
	const heading = $derived.by(() => {
		if (!title) return label;
		if (!showsLabel) return title;
		return `${label} ${title.toLowerCase()}`;
	});
</script>

<div class="edit-card-header">
	{#if icon}
		<span class="icon-tile"><ModuleIcon name={icon} /></span>
	{/if}
	<!-- A medium heading is 24px on a large screen, so the label stands above the 19px field labels below it. -->
	<h2 class="govuk-heading-m govuk-!-margin-bottom-0">{heading}</h2>
</div>

<style>
	.edit-card-header {
		display: flex;
		align-items: center;
		gap: 15px;
	}
</style>
