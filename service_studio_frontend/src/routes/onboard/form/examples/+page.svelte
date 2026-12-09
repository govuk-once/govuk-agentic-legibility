<script lang="ts">
	import ExamplePickerPage from '$lib/components/onboarding/ExamplePickerPage.svelte';
	import { formExamples } from '$lib/examples/forms';
</script>

<svelte:head>
	<title>Edit and review the form | Service Studio</title>
</svelte:head>

<ExamplePickerPage
	subject="form"
	heading="Edit and review the form"
	intro="Choose a form below to see whether it matches the schema, then open the graph."
	examples={formExamples}
/>
