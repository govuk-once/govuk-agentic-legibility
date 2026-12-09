import type { Workflow } from '$lib/schema/workflow/workflow';

/*
	The version a workflow is published as. Publishing a workflow that replaces a live one raises the last number of
	the live version by one, so 0.1.0 is published as 0.1.1. A bigger change may later call for a higher number, but
	that is not decided here. A workflow with no live version is new, and is published with the version it already has.

	A workflow holds its version in three places: the manifest, the manifest's list of processes, and each process
	file. They are all set to the same version when the workflow is published, so they never disagree.
*/

// The version the workflow is published as, and the live version it replaces when there is one.
export interface PublishVersion {
	version: string;
	replaces?: string;
}

/**
 * Raises the last number of a version by one, so 0.1.0 becomes 0.1.1. Anything after the three numbers, such as
 * -beta, belongs to the version before, so it is not carried over.
 */
export function nextVersion(version: string): string {
	const [major, minor, patch] = version.split(/[-+]/)[0].split('.').map(Number);
	return `${major}.${minor}.${patch + 1}`;
}

/**
 * Works out the version a workflow is published as. The live workflow is the original it was started from, if it
 * has one.
 */
export function publishVersion(workflow: Workflow, live: Workflow | undefined): PublishVersion {
	if (!live) return { version: workflow.manifest.version };
	return { version: nextVersion(live.manifest.version), replaces: live.manifest.version };
}

/**
 * Gives a copy of a workflow ready to publish, with its state set to live and its version set in all three places it
 * is held. The draft keeps its own state, so a workflow that fails to publish never says it is live.
 */
export function asLiveVersion(workflow: Workflow, version: string): Workflow {
	return {
		manifest: {
			...workflow.manifest,
			state: 'live',
			version,
			processes: workflow.manifest.processes.map((reference) => ({ ...reference, version }))
		},
		processes: Object.fromEntries(
			Object.entries(workflow.processes).map(([id, process]) => [id, { ...process, version }])
		)
	};
}
