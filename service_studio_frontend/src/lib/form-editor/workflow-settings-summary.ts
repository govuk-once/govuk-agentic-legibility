import { describeDuration } from '$lib/process-graph/describe-value';
import type { Manifest } from '$lib/schema/workflow/workflow';

/*
	The workflow settings of a form written in words, for the summary on the owner review.
*/

/**
 * Writes how long one run of the workflow may last in words, such as "7 days".
 */
export function describeRunTimeout(manifest: Manifest): string {
	return describeDuration(manifest.executor.run_timeout);
}
