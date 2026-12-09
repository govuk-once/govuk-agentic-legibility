import { formExamples } from '$lib/examples/forms';
import { serviceExamples } from '$lib/examples/services';
import type { Workflow } from '$lib/schema/workflow/workflow';

/**
 * Finds the form or service example with a slug, which is the name of its folder. Forms and services open in the same
 * editor, so no two examples may share a folder name. Gives nothing when there is no such example, or it does not match
 * the schema. This is the one function that changes when the examples are loaded from the workflow server.
 */
export function exampleWorkflow(slug: string | undefined): Workflow | undefined {
	return (
		[...formExamples, ...serviceExamples].find((example) => example.slug === slug)?.workflow ??
		undefined
	);
}
