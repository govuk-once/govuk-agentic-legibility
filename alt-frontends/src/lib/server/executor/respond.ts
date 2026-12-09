import { json } from '@sveltejs/kit';
import { ExecutorError } from './types';

/**
 * Runs an executor call for an `/api/engine` route, answering errors in
 * FastAPI's `{detail}` shape (what client.ts's `request()` reads).
 */
export async function respond(fn: () => Promise<unknown>, status = 200): Promise<Response> {
  try {
    return json(await fn(), { status });
  } catch (error) {
    if (error instanceof ExecutorError) return json({ detail: error.message }, { status: error.status });
    console.error('[executor] unexpected error:', error);
    return json({ detail: error instanceof Error ? error.message : 'Executor request failed' }, { status: 500 });
  }
}
