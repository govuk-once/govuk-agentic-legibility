import { json } from '@sveltejs/kit';
import { selectWorkflowForGoal } from '$lib/server/agent/select-workflow';
import { ExecutorError } from '$lib/server/executor';
import type { RequestHandler } from './$types';

// POST {goal, facts?} → the agent searches the workflow search server and
// picks one: {workflow | null, reason, candidates, trace}. Used by /agentic
// and /agent-original before they start a run.
export const POST: RequestHandler = async ({ request }) => {
  const body = (await request.json().catch(() => ({}))) as { goal?: string; facts?: string };
  const goal = body.goal?.trim();
  if (!goal) return json({ detail: 'goal is required' }, { status: 400 });

  try {
    return json(await selectWorkflowForGoal(goal, body.facts ?? ''));
  } catch (error) {
    const status = error instanceof ExecutorError ? error.status : 500;
    return json({ detail: error instanceof Error ? error.message : 'Workflow selection failed' }, { status });
  }
};
