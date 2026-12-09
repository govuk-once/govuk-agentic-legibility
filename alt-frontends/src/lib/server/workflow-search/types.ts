import type { WorkflowSearchResult } from '$lib/types';

export type { WorkflowSearchResult };

/**
 * One hit from the workflow search server's MCP tool (`query: str, limit: int`
 * → `[{workflow_id: str, version: str, id: str, description: str}]`), mapped
 * onto `WorkflowSearchResult` ($lib/types) so pickers and agent tools can use it like
 * any other workflow list entry. `id` is the slug (e.g. `govuk.forms.554`);
 * `workflow_id` is the Workflow Server's numeric id, kept as a string.
 */
export interface WorkflowSearch {
  /** `mcp` once WORKFLOW_SEARCH_URL is set; `local` (text match) until then. */
  readonly kind: 'mcp' | 'local';
  search(query: string, limit?: number): Promise<WorkflowSearchResult[]>;
}

export const DEFAULT_SEARCH_LIMIT = 10;
export const MAX_SEARCH_LIMIT = 50;

export function clampLimit(limit: number | undefined): number {
  if (!limit || !Number.isFinite(limit)) return DEFAULT_SEARCH_LIMIT;
  return Math.max(1, Math.min(MAX_SEARCH_LIMIT, Math.trunc(limit)));
}
