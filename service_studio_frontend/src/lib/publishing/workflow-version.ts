import type { Manifest, Workflow } from '$lib/schema/workflow/workflow';

/*
	The version a workflow is published as. Publishing a workflow that replaces a live one raises the last number of
	the live version by one, so 0.1.0 is published as 0.1.1, unless a developer set a higher version in the workflow
	settings. A workflow with no live version is new, and is published with the version it already has.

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
	const [major, minor, patch] = versionNumbers(version);
	return `${major}.${minor}.${patch + 1}`;
}

// The three numbers of a version, without anything after them such as -beta.
function versionNumbers(version: string): number[] {
	return version.split(/[-+]/)[0].split('.').map(Number);
}

/**
 * Tells whether a version is higher than another, comparing the three numbers in turn, so 1.0.0 is higher than
 * 0.9.12.
 */
export function isHigherVersion(version: string, than: string): boolean {
	const numbers = versionNumbers(version);
	const others = versionNumbers(than);
	const differs = numbers.findIndex((number, index) => number !== others[index]);
	return differs !== -1 && numbers[differs] > others[differs];
}

/**
 * Works out the version a workflow is published as. The live manifest is that of the original the workflow was
 * started from, if it has one. A draft still holds the live version unless a developer set another, so a different
 * version is the one the developer chose. A developer who gives the workflow another id makes it a different journey,
 * which replaces nothing and keeps the version it has.
 */
export function publishVersion(manifest: Manifest, live?: Manifest): PublishVersion {
	if (live === undefined || manifest.id !== live.id) return { version: manifest.version };
	const version = manifest.version === live.version ? nextVersion(live.version) : manifest.version;
	return { version, replaces: live.version };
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
