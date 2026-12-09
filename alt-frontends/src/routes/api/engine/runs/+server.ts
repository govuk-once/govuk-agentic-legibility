import { json } from '@sveltejs/kit';
import { getExecutor } from '$lib/server/executor';
import { respond } from '$lib/server/executor/respond';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => respond(() => getExecutor().listActiveRuns());

export const POST: RequestHandler = async ({ request }) => {
  const body = (await request.json().catch(() => ({}))) as { workflow_id?: string | number };
  if (body.workflow_id === undefined || body.workflow_id === null || body.workflow_id === '') {
    return json({ detail: 'workflow_id is required' }, { status: 400 });
  }
  return respond(() => getExecutor().startRun(String(body.workflow_id)), 201);
};
