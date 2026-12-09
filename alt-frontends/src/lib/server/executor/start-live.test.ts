import { loadEnv } from 'vite';
import { describe, expect, it } from 'vitest';
import { createEngineExecutor } from './engine';
import { createWorkflowServerClient } from './workflow-server';

// Live check against the deployed Workflow Server and Execution Engine.
// Skipped unless EXECUTION_ENGINE_URL and WORKFLOW_SERVER_URL are set (in the
// shell or .env). Starts one real run, then cancels it.
const env = { ...loadEnv('', process.cwd(), ''), ...process.env };
const ENGINE = env.EXECUTION_ENGINE_URL;
const WORKFLOW_SERVER = env.WORKFLOW_SERVER_URL;
const WORKFLOW = env.LIVE_WORKFLOW ?? '554';

describe.skipIf(!ENGINE || !WORKFLOW_SERVER)('startRun against the live servers', () => {
  it(`resolves the version of ${WORKFLOW} then starts it on the engine`, { timeout: 60_000 }, async () => {
    const calls: Array<{ method: string; url: string; status?: number; body?: unknown }> = [];
    const recordingFetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const call: (typeof calls)[number] = {
        method: (init.method ?? 'GET').toUpperCase(),
        url: String(input),
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined
      };
      calls.push(call);
      const response = await fetch(input, init);
      call.status = response.status;
      return response;
    }) as typeof fetch;

    const workflowServer = createWorkflowServerClient(WORKFLOW_SERVER!, recordingFetch);
    const executor = createEngineExecutor({ baseUrl: ENGINE!, workflowServer, fetchImpl: recordingFetch });

    const expected = await workflowServer.resolveVersion(WORKFLOW);
    calls.length = 0;

    let runId: string | undefined;
    try {
      ({ workflow_id: runId } = await executor.startRun(WORKFLOW));
    } finally {
      const strip = (u: string) => u.replace(ENGINE!, '<engine>').replace(WORKFLOW_SERVER!, '<workflow-server>');
      console.log(calls.map((c) => `${c.method} ${strip(c.url)} → ${c.status}${c.body ? ' ' + JSON.stringify(c.body) : ''}`).join('\n'));
    }

    const lookup = calls.findIndex((c) => c.method === 'GET' && c.url.startsWith(WORKFLOW_SERVER!) && /\/api\/v1\/workflows\/\d+$/.test(c.url));
    const start = calls.findIndex((c) => c.method === 'POST' && c.url.startsWith(ENGINE!) && c.url.endsWith('/api/workflows'));
    expect(lookup).toBeGreaterThanOrEqual(0);
    expect(start).toBeGreaterThan(lookup);
    expect(calls[start].body).toEqual({ workflow_id: expected.workflowId, version: expected.version });
    // The engine must accept id + version first time — no inline-definition fallback.
    expect(calls[start].status).toBe(201);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(runId).toBeTruthy();

    try {
      const state = await executor.getRunState(runId!);
      console.log(`run ${runId}: status ${state.status}`);
    } finally {
      const cancelled = await executor.cancelRun(runId!, 'alt-frontends live start test').catch((e) => e);
      console.log(`cancel: ${cancelled instanceof Error ? cancelled.message : cancelled.status}`);
    }
  });
});
