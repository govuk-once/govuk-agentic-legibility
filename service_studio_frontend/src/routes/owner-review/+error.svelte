<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import DraftProblemPage from '$lib/components/layout/DraftProblemPage.svelte';

	// The owner review stops here when its draft cannot be opened. A draft whose problems were listed did not match the
	// schema. Any other error says in its message why there is nothing to review.
	const issues = $derived(page.error?.issues);
</script>

<DraftProblemPage
	problem={issues ? { ok: false, reason: 'invalid', issues } : { ok: false, reason: 'missing' }}
	startHref={resolve('/onboard')}
	title="Owner review"
>
	{#snippet missing()}
		<h1 class="govuk-heading-xl">Nothing to review yet</h1>
		<p class="govuk-body">
			{page.error?.message}.
			<a class="govuk-link" href={resolve('/onboard')}>Go to the start page</a> to open one of your drafts,
			then send it to review.
		</p>
	{/snippet}
</DraftProblemPage>
