<script lang="ts">
	import Progress from '$lib/components/Progress.svelte';
	import ReviewPageTitle from '$lib/components/ReviewPageTitle.svelte';
	import { stagesAt } from '$lib/components/progress-stages';
	import { formStageLinks } from '$lib/form-editor/form-stage-links';
	import type { LayoutProps } from './$types';

	// The stages and the title are the same on every step of the owner review, so they are drawn once here. The page
	// after publishing sits outside this group, because it has neither.
	let { data, children }: LayoutProps = $props();

	// Signing off is the last step of the owner review, so every page of it shows the owner review as current, and the
	// banner links back to the stages before it.
	const stages = stagesAt('Owner review', formStageLinks);
</script>

<Progress {stages} />

<main>
	<ReviewPageTitle
		caption={data.workflow.manifest.description}
		heading="Owner review"
		intro="Check the details, clear any problems, then sign off so the form can be published."
	/>
	{@render children()}
</main>

