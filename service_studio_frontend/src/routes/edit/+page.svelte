<script lang="ts">
	import { resolve } from '$app/paths';
	import DraftProblemPage from '$lib/components/layout/DraftProblemPage.svelte';
	import EditorPage from '$lib/components/editor/EditorPage.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

{#if data.opened.ok}
	<EditorPage
		workflow={data.opened.draft.workflow}
		draft={data.opened.draft}
		startView={data.view}
	/>
{:else}
	<DraftProblemPage problem={data.opened} startHref={resolve('/onboard')} />
{/if}
