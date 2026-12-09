import { env } from '$env/dynamic/private';
import { getExecutor, isMockEnabled } from '$lib/server/executor';
import { createLocalSearch } from './local';
import { createMcpSearch } from './mcp';
import type { WorkflowSearch } from './types';

export type { WorkflowSearch, WorkflowSearchResult } from './types';
export { DEFAULT_SEARCH_LIMIT } from './types';

// Workflow search, for both the agent tool (`search_workflows`) and the
// manual pickers (`GET /api/engine/workflows/search`).
//
//   WORKFLOW_SEARCH_URL set   → the search server's MCP tool at <url>/mcp
//   unset, or mock mode       → local text match over the executor's list

const local = createLocalSearch(() => getExecutor().listWorkflows());
let mcp: { key: string; search: WorkflowSearch } | null = null;

export function getWorkflowSearch(): WorkflowSearch {
  const baseUrl = env.WORKFLOW_SEARCH_URL;
  if (!baseUrl || isMockEnabled()) return local;
  const key = `${baseUrl}|${env.WORKFLOW_SEARCH_TOOL ?? ''}`;
  if (mcp?.key !== key) {
    mcp = { key, search: createMcpSearch({ baseUrl, toolName: env.WORKFLOW_SEARCH_TOOL || undefined }) };
  }
  return mcp.search;
}
