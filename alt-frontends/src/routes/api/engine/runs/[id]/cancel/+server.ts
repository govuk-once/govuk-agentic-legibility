import { getExecutor } from '$lib/server/executor';
import { respond } from '$lib/server/executor/respond';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request }) => {
  const body = (await request.json().catch(() => ({}))) as { reason?: string };
  return respond(() => getExecutor().cancelRun(params.id, body.reason ?? ''));
};
