import { describe, expect, it } from 'vitest';
import { createEngineExecutor } from './engine';
import { createWorkflowServerClient } from './workflow-server';

// End-to-end routing check with the real engine + Workflow Server clients:
// starting a run must POST to the Execution Engine; the Workflow Server is
// only ever read (GET) to resolve ids/definitions.
const ENGINE = 'http://engine.test';
const WORKFLOW_SERVER = 'http://workflow-server.test';

function recordingFetch({ engineFetchBroken = false } = {}) {
  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  const impl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = (init.method ?? 'GET').toUpperCase();
    calls.push({ method, url, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
    const reply = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

    if (url.startsWith(WORKFLOW_SERVER)) {
      const path = new URL(url).pathname;
      if (path === '/api/v1/workflows')
        return reply({ workflows: [{ workflow_id: 554, id: 'govuk.forms.554', version: '0.2.0' }], next_key: null });
      if (path === '/api/v1/workflows/554') return reply({ workflow_id: 554, versions: ['0.2.0'] });
      if (path === '/api/v1/workflows/554/0.2.0')
        return reply({
          workflow_id: '554',
          id: 'govuk.forms.554',
          version: '0.2.0',
          entry: 'main',
          processes: [{ process_id: 'main', version: '0.2.0' }]
        });
      if (path === '/api/v1/processes/main/0.2.0') return reply({ id: 'main', start: 'a', states: {} });
      return reply({ detail: 'Not Found' }, 404);
    }
    if (method === 'POST' && url === `${ENGINE}/api/workflows` && engineFetchBroken && JSON.parse(String(init.body)).workflow_id)
      return reply({ detail: "Failed to fetch workflow definition: ValidationError: Entry process 'None' not found" }, 400);
    if (method === 'POST' && url === `${ENGINE}/api/workflows`)
      return reply({ execution_id: 'forms-554-abc', status: 'Running', transcript: [] }, 201);
    return reply({ detail: 'Not Found' }, 404);
  }) as typeof fetch;
  return { impl, calls };
}

describe('startRun routing', () => {
  for (const key of ['554', 'govuk.forms.554']) {
    it(`starts "${key}" on the Execution Engine, not the Workflow Server`, async () => {
      const { impl, calls } = recordingFetch();
      const executor = createEngineExecutor({
        baseUrl: ENGINE,
        workflowServer: createWorkflowServerClient(WORKFLOW_SERVER, impl),
        fetchImpl: impl
      });

      expect(await executor.startRun(key)).toEqual({ workflow_id: 'forms-554-abc' });

      const starts = calls.filter((c) => c.method === 'POST');
      expect(starts).toEqual([{ method: 'POST', url: `${ENGINE}/api/workflows`, body: { workflow_id: 554, version: '0.2.0' } }]);
      expect(calls.filter((c) => c.url.startsWith(WORKFLOW_SERVER)).every((c) => c.method === 'GET')).toBe(true);
    });

    it(`looks up the version of "${key}" on the Workflow Server before starting it`, async () => {
      const { impl, calls } = recordingFetch();
      const executor = createEngineExecutor({
        baseUrl: ENGINE,
        workflowServer: createWorkflowServerClient(WORKFLOW_SERVER, impl),
        fetchImpl: impl
      });

      await executor.startRun(key);

      const versionLookup = calls.findIndex((c) => c.method === 'GET' && c.url === `${WORKFLOW_SERVER}/api/v1/workflows/554`);
      const engineStart = calls.findIndex((c) => c.method === 'POST' && c.url === `${ENGINE}/api/workflows`);
      expect(versionLookup).toBeGreaterThanOrEqual(0);
      expect(engineStart).toBeGreaterThan(versionLookup);
      expect(calls[engineStart].body).toEqual({ workflow_id: 554, version: '0.2.0' });
    });
  }

  it('retries with the definition inline when the engine cannot fetch it by id', async () => {
    const { impl, calls } = recordingFetch({ engineFetchBroken: true });
    const executor = createEngineExecutor({
      baseUrl: ENGINE,
      workflowServer: createWorkflowServerClient(WORKFLOW_SERVER, impl),
      fetchImpl: impl
    });

    expect(await executor.startRun('554')).toEqual({ workflow_id: 'forms-554-abc' });

    const starts = calls.filter((c) => c.method === 'POST');
    expect(starts.map((c) => c.url)).toEqual([`${ENGINE}/api/workflows`, `${ENGINE}/api/workflows`]);
    expect(starts[0].body).toEqual({ workflow_id: 554, version: '0.2.0' });
    const inline = (starts[1].body as { definition: { id: string; entry: string; processes: Record<string, unknown> } }).definition;
    expect(inline.id).toBe('govuk.forms.554');
    expect(inline.entry).toBe('main');
    expect(Object.keys(inline.processes)).toEqual(['main']);
  });

  it('does not retry other engine errors', async () => {
    const { impl, calls } = recordingFetch();
    const executor = createEngineExecutor({
      baseUrl: 'http://other-engine.test',
      workflowServer: createWorkflowServerClient(WORKFLOW_SERVER, impl),
      fetchImpl: impl
    });
    await expect(executor.startRun('554')).rejects.toMatchObject({ status: 404 });
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });
});
