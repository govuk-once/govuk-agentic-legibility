import { getExecutor } from '$lib/server/executor';
import { getWorkflowSearch } from '$lib/server/workflow-search';
import type { WorkflowDefinition } from '$lib/graph/fsm';

// Best search hit for the keyword, as a full definition. Uses the workflow
// search server (or its local stand-in) — slugs like `govuk.forms.554` carry
// no meaning, so durable_poc's substring match over ids no longer works.
export async function findWorkflowByIntent(domainKeyword: string): Promise<WorkflowDefinition> {
  const [best] = await getWorkflowSearch().search(domainKeyword, 1);
  if (best) return getExecutor().getWorkflowDefinition(best.workflow_id || best.id);
  return findWorkflowBySubstring(domainKeyword);
}

// Port of durable_poc/agent/tools.py:find_workflow_by_intent — substring match
// over ids/slugs/names, kept as the fallback when search finds nothing.
async function findWorkflowBySubstring(domainKeyword: string): Promise<WorkflowDefinition> {
  const workflows = await getExecutor().listWorkflows();
  const keyword = domainKeyword.trim().toLowerCase();

  for (const wf of workflows as unknown[]) {
    if (typeof wf === 'string') {
      if (wf.toLowerCase().includes(keyword)) {
        return getExecutor().getWorkflowDefinition(wf);
      }
      continue;
    }

    if (wf && typeof wf === 'object') {
      const w = wf as Record<string, unknown>;
      const wfId = String(w.id ?? '').toLowerCase();
      const wfSlug = String(w.slug ?? '').toLowerCase();
      const wfName = String(w.name ?? '').toLowerCase();

      if (wfId.includes(keyword) || wfSlug.includes(keyword) || wfName.includes(keyword)) {
        const targetId = (w.id ?? w.slug ?? wfId) as string;
        return getExecutor().getWorkflowDefinition(String(targetId));
      }
    }
  }

  throw new Error(`No workflow found matching keyword: ${domainKeyword}`);
}

function looksLikeIdentifier(workflowId: string): boolean {
  return /^\d+$/.test(workflowId) || workflowId.includes('.') || workflowId.includes('-');
}

// Port of durable_poc/agent/tools.py:get_workflow_definition's keyword-search fallback.
export async function resolveWorkflowDefinition(workflowId: string): Promise<WorkflowDefinition> {
  if (!looksLikeIdentifier(workflowId)) {
    return findWorkflowByIntent(workflowId);
  }
  return getExecutor().getWorkflowDefinition(workflowId);
}
