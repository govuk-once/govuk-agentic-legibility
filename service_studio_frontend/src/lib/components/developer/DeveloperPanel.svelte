<script lang="ts">
	import type { Snippet } from 'svelte';
	import EditCardHeader from '$lib/components/edit-cards/EditCardHeader.svelte';
	import type { ModuleIconName } from '$lib/components/modules/ModuleIcon.svelte';

	/*
		The wide side panel of the developer view, such as the panel of the workflow settings or of one developer step.
		It has the same heading as an edit card with the title of what is edited beside the label, and the panel's form
		below it.
	*/
	interface Props {
		icon?: ModuleIconName;
		label: string;
		// What is being edited, shown in the heading and heard by a screen reader when moving into the panel.
		title: string;
		children: Snippet;
	}

	let { icon, label, title, children }: Props = $props();
</script>

<div class="developer-panel" role="group" aria-label="{title}, editing">
	<div class="developer-panel__header">
		<EditCardHeader {icon} {label} {title} />
	</div>

	<div class="developer-panel__body">
		{@render children()}
	</div>
</div>

<style>
	.developer-panel {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
		background-color: #ffffff;
		font-family: 'GDS Transport', arial, sans-serif;
	}

	/* The heading has no line under it, as on an edit card. There is no padding below it, because the body under it
		starts with its own. */
	.developer-panel__header {
		padding: 20px 20px 0;
	}

	.developer-panel__body {
		flex: 1 1 auto;
		overflow-y: auto;
		padding: 20px;
	}
</style>
