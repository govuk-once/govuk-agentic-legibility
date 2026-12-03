import { getExecutor } from '$lib/server/executor';
import { sseResponse, watchRunStream } from '$lib/server/executor/events';
import type { RequestHandler } from './$types';

// Neither executor pushes events; this polls run state and streams the diffs
// as the `RunEvent`s sse.ts expects.
export const GET: RequestHandler = ({ params, request }) => {
  const executor = getExecutor();
  return sseResponse(watchRunStream(params.id, (id) => executor.getRunState(id), request.signal));
};
