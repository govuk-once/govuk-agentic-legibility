import type { WorkflowIssue } from '$lib/schema/workflow/validate';

// Why a draft could not be opened. The editor and the owner review both give it to the page that shows a draft
// problem, so they describe a missing or broken draft the same way.
export type DraftLoadProblem =
	{ ok: false; reason: 'missing' } | { ok: false; reason: 'invalid'; issues: WorkflowIssue[] };
