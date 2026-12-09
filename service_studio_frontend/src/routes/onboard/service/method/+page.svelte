<script lang="ts">
	import { resolve } from '$app/paths';
	import OnboardMethodPage from '$lib/components/onboarding/OnboardMethodPage.svelte';
</script>

<svelte:head>
	<title>Choose a drafting method | Service Studio</title>
</svelte:head>

<OnboardMethodPage
	backHref={resolve('/onboard')}
	caption="Start a new service, step 1 of 2"
	automationHint="An assistant reads what is already on GOV.UK, plus anything you give it, and drafts a service journey and graph. Steps and conditions remain editable until published."
	existingOption={{
		label: 'Start from an existing service',
		hint: 'Choose an example service and use its steps and questions as your starting point.'
	}}
/>
