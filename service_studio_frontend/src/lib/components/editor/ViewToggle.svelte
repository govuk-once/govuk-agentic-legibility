<script module lang="ts">
	// The ways the journey can be shown: as a graph, or as the list a developer uses to set up the technical steps and the
	// settings of the whole workflow.
	export type EditorView = 'graph' | 'developer';
</script>

<script lang="ts">
	let { view = $bindable() }: { view: EditorView } = $props();
</script>

<div class="view-toggle" role="group" aria-label="View">
	<button
		class="view-toggle__button"
		type="button"
		aria-pressed={view === 'graph'}
		onclick={() => (view = 'graph')}
	>
		Graph
	</button>
	<button
		class="view-toggle__button"
		type="button"
		aria-pressed={view === 'developer'}
		onclick={() => (view = 'developer')}
	>
		Developer
	</button>
</div>
