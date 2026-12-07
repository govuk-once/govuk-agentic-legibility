import { formExamples } from '$lib/examples/forms';
import { serviceExamples } from '$lib/examples/services';
import { withApiCallDefaults } from '$lib/schema/frontend/workflow-settings';
import type { State } from '$lib/schema/workflow/process';
import type { Workflow } from '$lib/schema/workflow/workflow';

/*
	What changed in a workflow since it was opened, for the owner review. The workflow is compared with the example it
	was started from, which stands in for the live version. A draft remembers the slug of that example as
	startedFrom, and the example is found again among the examples bundled with the app. A workflow made through
	Create was not started from an example, so it has no original and every state in it counts as added.

	Only originalWorkflow knows where the original comes from. It looks among the form and service examples for now, and
	is the one function that changes when the examples are loaded from the workflow server.
*/

// How many states were added, changed and removed, how many are the same as in the original, and whether the settings
// of the whole workflow, such as its run timeout, are different from the original.
export interface WorkflowChanges {
	settingsChanged: boolean;
	added: number;
	changed: number;
	removed: number;
	unchanged: number;
}

/**
 * Finds the example a draft was started from. Gives nothing for a draft with no example, or one whose example is no
 * longer in the app or no longer matches the schema.
 */
export function originalWorkflow(startedFrom: string | undefined): Workflow | undefined {
	return (
		[...formExamples, ...serviceExamples].find((example) => example.slug === startedFrom)
			?.workflow ?? undefined
	);
}

/**
 * Writes a value as JSON with the keys of every object in name order. Editing a state can rebuild it with its keys
 * in a different order, so the keys are sorted before two states are compared, and a key moving is not counted as a
 * change. A key with no value is left out, the same as a key that is not there.
 */
function sortedJson(value: unknown): string {
	return JSON.stringify(value, (_key, inner: unknown) =>
		inner && typeof inner === 'object' && !Array.isArray(inner)
			? Object.fromEntries(
					Object.entries(inner).sort(([first], [second]) => first.localeCompare(second))
				)
			: inner
	);
}

/**
 * Lists every state of a workflow by its process and its code, because two processes can each have a state with the
 * same code.
 */
function allStates(workflow: Workflow): Record<string, State> {
	return Object.fromEntries(
		Object.entries(workflow.processes).flatMap(([id, { states }]) =>
			Object.entries(states).map(([code, state]) => [`${id}/${code}`, state])
		)
	);
}

/**
 * Counts what changed in every process of a workflow since the original. States are matched by process and code. A
 * code only in the workflow was added, a code only in the original was removed, and a code in both was changed when
 * anything inside the state is different. The workflow settings are the executor and defaults in the manifest. A new
 * workflow has no original settings, so its settings are not counted as changed. Send to review fills in any API call
 * defaults that are missing, so they are filled in on the original too and are not counted as a change nobody made.
 */
export function workflowChanges(
	workflow: Workflow,
	original: Workflow | undefined
): WorkflowChanges {
	const states = allStates(workflow);
	const originalStates = original ? allStates(original) : {};

	const settingsOf = ({ manifest }: Workflow) =>
		sortedJson([manifest.executor, withApiCallDefaults(manifest).defaults]);
	const settingsChanged = original !== undefined && settingsOf(workflow) !== settingsOf(original);

	const changes: WorkflowChanges = {
		settingsChanged,
		added: 0,
		changed: 0,
		removed: 0,
		unchanged: 0
	};
	for (const [code, state] of Object.entries(states)) {
		if (!(code in originalStates)) changes.added += 1;
		else if (sortedJson(state) === sortedJson(originalStates[code])) changes.unchanged += 1;
		else changes.changed += 1;
	}
	changes.removed = Object.keys(originalStates).filter((code) => !(code in states)).length;
	return changes;
}
