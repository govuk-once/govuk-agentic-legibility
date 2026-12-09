<script lang="ts">
	import EditorPage from '$lib/components/editor/EditorPage.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<!-- The page is shown afresh for each example, so the shapes placed on the canvas of one and the boxes dragged on it
	never carry over to another. -->
{#key data.slug}
	<EditorPage workflow={data.workflow} startedFrom={data.slug} />
{/key}
