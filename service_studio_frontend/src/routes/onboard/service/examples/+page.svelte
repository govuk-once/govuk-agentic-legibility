<script lang="ts">
	import ExamplePickerPage from '$lib/components/onboarding/ExamplePickerPage.svelte';
	import { serviceExamples } from '$lib/examples/services';
</script>

<svelte:head>
	<title>Edit and review the service | Service Studio</title>
</svelte:head>

<ExamplePickerPage
	subject="service"
	heading="Edit and review the service"
	intro="Choose a service below to see whether it matches the schema, then open the graph."
	examples={serviceExamples}
/>
