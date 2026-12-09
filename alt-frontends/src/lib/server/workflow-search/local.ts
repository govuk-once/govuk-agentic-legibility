import type { WorkflowSummary } from '$lib/types';
import { clampLimit, type WorkflowSearch, type WorkflowSearchResult } from './types';

// Stand-in for the search server until it exists (WORKFLOW_SEARCH_URL unset),
// and in mock mode: a plain text match over the active executor's workflow
// list. Every query word must appear in the id, name or description; results
// are ranked by how many fields match. An empty query returns the first
// `limit` workflows.

export function toSearchResult(summary: WorkflowSummary): WorkflowSearchResult {
  const s = summary as WorkflowSummary & { workflow_id?: unknown; version?: unknown; description?: unknown };
  return {
    id: summary.id,
    slug: String(s.slug ?? summary.id),
    workflow_id: s.workflow_id === undefined || s.workflow_id === null ? '' : String(s.workflow_id),
    version: s.version === undefined || s.version === null ? '' : String(s.version),
    description: typeof s.description === 'string' ? s.description : (summary.name ?? ''),
    ...(summary.name ? { name: summary.name } : {})
  };
}

export function rankWorkflows(workflows: WorkflowSummary[], query: string, limit: number): WorkflowSearchResult[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const results = workflows.map(toSearchResult);
  if (words.length === 0) return results.slice(0, limit);

  return results
    .map((result) => {
      const fields = [result.id, result.workflow_id, result.name ?? '', result.description].map((f) => f.toLowerCase());
      const haystack = fields.join(' ');
      if (!words.every((w) => haystack.includes(w))) return null;
      const score = words.reduce((sum, w) => sum + fields.filter((f) => f.includes(w)).length, 0);
      return { result, score };
    })
    .filter((hit): hit is { result: WorkflowSearchResult; score: number } => hit !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((hit) => hit.result);
}

export function createLocalSearch(listWorkflows: () => Promise<WorkflowSummary[]>): WorkflowSearch {
  return {
    kind: 'local',
    async search(query, limit) {
      return rankWorkflows(await listWorkflows(), query, clampLimit(limit));
    }
  };
}
