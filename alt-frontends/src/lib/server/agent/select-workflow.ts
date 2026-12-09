import type { WorkflowSearchResult } from '$lib/types';
import { createConversation, stepConversation } from './run-turn';
import { buildSearchWorkflowsToolDef, type ToolDef } from './tool-defs';

// Pre-run workflow choice for the autonomous frontends (/agentic,
// /agent-original): one agent step that searches the workflow search server's
// MCP tool for the user's goal and commits to a single result. It can only
// choose a workflow that one of its searches returned, so it can't invent an
// id. Starting the run stays with the page, as before.

export interface TraceEntry {
  category: string;
  summary: string;
  detail?: unknown;
}

export interface WorkflowSelection {
  /** The chosen workflow, or null if the agent found no clear match. */
  workflow: WorkflowSearchResult | null;
  reason: string;
  /** Every distinct result the agent's searches returned, best first. */
  candidates: WorkflowSearchResult[];
  trace: TraceEntry[];
}

export type StepFn = typeof stepConversation;

const SELECT_SYSTEM_PROMPT = `You choose which government service workflow to start for a user.

You are given the user's goal and, optionally, facts they have shared. Use \`search_workflows\` to find candidate workflows. Search with short plain-language descriptions of the goal; if the first results don't fit, try rephrasing (synonyms, the official service name, the form name) — up to 3 searches.

Then call exactly one of:
- \`choose_workflow\` with the workflow_id of the result whose description clearly fits the goal, and a one-sentence reason.
- \`no_clear_match\` with a one-sentence reason, if no result fits or several fit equally well. Do not guess.

Only choose a workflow_id returned by search_workflows. Do not start the workflow and do not ask the user questions.`;

const keyOf = (r: WorkflowSearchResult) => r.workflow_id || r.id;

export async function selectWorkflowForGoal(
  goal: string,
  facts = '',
  { step = stepConversation }: { step?: StepFn } = {}
): Promise<WorkflowSelection> {
  const trace: TraceEntry[] = [];
  const seen = new Map<string, WorkflowSearchResult>();
  let decision: { workflowId: string | null; reason: string } | null = null;

  const search = buildSearchWorkflowsToolDef({
    trace: (category, summary, detail) => trace.push({ category, summary, detail })
  });
  const tools: ToolDef[] = [
    {
      ...search,
      execute: async (input) => {
        const results = (await search.execute(input)) as WorkflowSearchResult[];
        for (const r of results) if (!seen.has(keyOf(r))) seen.set(keyOf(r), r);
        return results;
      }
    },
    {
      name: 'choose_workflow',
      description: 'Commit to the workflow to start. workflow_id must come from a search_workflows result.',
      parameters: {
        type: 'object',
        properties: {
          workflow_id: { type: 'string', description: 'The workflow_id of the chosen search result.' },
          reason: { type: 'string', description: 'One sentence on why it fits the goal.' }
        },
        required: ['workflow_id', 'reason']
      },
      execute: async (input: { workflow_id: string | number; reason: string }) => {
        const workflowId = String(input.workflow_id);
        if (!seen.has(workflowId)) {
          return { error: `workflow_id ${workflowId} was not returned by search_workflows; choose one that was.` };
        }
        decision = { workflowId, reason: input.reason ?? '' };
        trace.push({ category: 'AGENT', summary: 'Chose workflow', detail: { workflow_id: workflowId, reason: input.reason } });
        return { ok: true };
      }
    },
    {
      name: 'no_clear_match',
      description: 'Report that no search result clearly fits the goal (or several fit equally).',
      parameters: {
        type: 'object',
        properties: { reason: { type: 'string', description: 'One sentence explaining why.' } },
        required: ['reason']
      },
      execute: async (input: { reason: string }) => {
        decision = { workflowId: null, reason: input.reason ?? '' };
        trace.push({ category: 'AGENT', summary: 'No clear workflow match', detail: input.reason });
        return { ok: true };
      }
    }
  ];

  const prompt = facts.trim() ? `User's goal: ${goal.trim()}\n\nFacts the user has shared:\n${facts.trim()}` : `User's goal: ${goal.trim()}`;
  await step(createConversation(), prompt, SELECT_SYSTEM_PROMPT, tools);

  const candidates = [...seen.values()];
  const made = decision as { workflowId: string | null; reason: string } | null;
  if (!made) {
    return { workflow: null, reason: 'The agent did not choose a workflow.', candidates, trace };
  }
  return { workflow: made.workflowId ? (seen.get(made.workflowId) ?? null) : null, reason: made.reason, candidates, trace };
}
