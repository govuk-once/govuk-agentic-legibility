import { describe, expect, it } from 'vitest';
import { compareVersions, createWorkflowServerClient } from './workflow-server';
import { fakeFetch } from './test-helpers';
import { ExecutorError } from './types';

const WS = 'http://ws.test';
const LIST = `GET ${WS}/api/v1/workflows?limit=100`;

// Shapes captured from the deployed Workflow Server.
const definition554 = {
  workflow_id: '554',
  id: 'govuk.forms.554',
  version: '0.2.0',
  schema: 'Workflow/0.2',
  entry: 'vt9_554',
  executor: { workflow_id_template: 'forms-554-{{id}}' },
  processes: [{ process_id: 'vt9_554', version: '0.2.0' }]
};
const process554 = { process_id: 'vt9_554', version: '0.2.0', start: 'declaration', states: {}, vars: {} };

describe('workflow server client', () => {
  it('follows next_key across pages and keeps the latest version of each workflow', async () => {
    const { impl, calls } = fakeFetch({
      [LIST]: {
        body: {
          workflows: [
            { workflow_id: 1, id: 'dvla.change_of_address', version: '0.1.0' },
            { workflow_id: 1, id: 'dvla.change_of_address', version: '0.10.0' }
          ],
          next_key: { workflow_id: 1, version: '0.10.0' }
        }
      },
      [`GET ${WS}/api/v1/workflows?limit=100&start_workflow_id=1&start_version=0.10.0`]: {
        body: { workflows: [{ workflow_id: 554, id: 'govuk.forms.554', version: '0.2.0' }], next_key: null }
      }
    });
    const client = createWorkflowServerClient(`${WS}/`, impl);
    expect(await client.listWorkflows()).toEqual([
      { id: 'dvla.change_of_address', slug: 'dvla.change_of_address', workflow_id: 1, version: '0.10.0' },
      { id: 'govuk.forms.554', slug: 'govuk.forms.554', workflow_id: 554, version: '0.2.0' }
    ]);

    // Cached: a second call doesn't refetch.
    await client.listWorkflows();
    expect(calls).toHaveLength(2);
  });

  it('fetches the latest version of a definition by numeric id and assembles its processes', async () => {
    const { impl, calls } = fakeFetch({
      [`GET ${WS}/api/v1/workflows/554`]: { body: { workflow_id: 554, versions: ['0.1.0', '0.2.0'] } },
      [`GET ${WS}/api/v1/workflows/554/0.2.0`]: { body: definition554 },
      [`GET ${WS}/api/v1/processes/vt9_554/0.2.0`]: { body: process554 }
    });
    const definition = await createWorkflowServerClient(WS, impl).getDefinition('554');
    expect(definition.id).toBe('govuk.forms.554');
    expect(definition.processes).toEqual({ vt9_554: process554 });
    expect(calls.map((c) => c.url.replace(WS, ''))).toEqual([
      '/api/v1/workflows/554',
      '/api/v1/workflows/554/0.2.0',
      '/api/v1/processes/vt9_554/0.2.0'
    ]);
  });

  it('resolves a slug to its numeric id through the list', async () => {
    const { impl } = fakeFetch({
      [LIST]: { body: { workflows: [{ workflow_id: 554, id: 'govuk.forms.554', version: '0.2.0' }], next_key: null } },
      [`GET ${WS}/api/v1/workflows/554`]: { body: { workflow_id: 554, versions: ['0.2.0'] } },
      [`GET ${WS}/api/v1/workflows/554/0.2.0`]: { body: definition554 },
      [`GET ${WS}/api/v1/processes/vt9_554/0.2.0`]: { body: process554 }
    });
    expect((await createWorkflowServerClient(WS, impl).getDefinition('govuk.forms.554')).id).toBe('govuk.forms.554');
  });

  it('honours a pinned @version without looking up versions', async () => {
    const { impl, calls } = fakeFetch({
      [`GET ${WS}/api/v1/workflows/554/0.1.0`]: { body: { ...definition554, version: '0.1.0' } },
      [`GET ${WS}/api/v1/processes/vt9_554/0.2.0`]: { body: process554 }
    });
    await createWorkflowServerClient(WS, impl).getDefinition('554@0.1.0');
    expect(calls[0].url).toBe(`${WS}/api/v1/workflows/554/0.1.0`);
  });

  it('resolves the latest version, or a pinned one, without fetching the definition', async () => {
    const { impl, calls } = fakeFetch({
      [LIST]: { body: { workflows: [{ workflow_id: 554, id: 'govuk.forms.554', version: '0.2.0' }], next_key: null } },
      [`GET ${WS}/api/v1/workflows/554`]: { body: { workflow_id: 554, versions: ['0.9.0', '0.10.0'] } }
    });
    const client = createWorkflowServerClient(WS, impl);
    expect(await client.resolveVersion('govuk.forms.554')).toEqual({ workflowId: 554, version: '0.10.0' });
    expect(await client.resolveVersion('554@0.1.0')).toEqual({ workflowId: 554, version: '0.1.0' });
    expect(calls.some((c) => c.url.includes('/api/v1/workflows/554/'))).toBe(false);
    await expect(client.resolveVersion('nope')).rejects.toMatchObject({ status: 404 });
  });

  it('reports unknown slugs and ids as 404s', async () => {
    const { impl } = fakeFetch({ [LIST]: { body: { workflows: [], next_key: null } } });
    const client = createWorkflowServerClient(WS, impl);
    await expect(client.getDefinition('nope')).rejects.toMatchObject({ status: 404, message: 'Workflow not found: nope' });
    await expect(client.getDefinition('999')).rejects.toMatchObject({ status: 404, message: 'Workflow not found: 999' });
  });

  it('rejects a process that comes back under the wrong id', async () => {
    const { impl } = fakeFetch({
      [`GET ${WS}/api/v1/workflows/554/0.2.0`]: { body: definition554 },
      [`GET ${WS}/api/v1/processes/vt9_554/0.2.0`]: { body: { process_id: 'other' } }
    });
    const error = await createWorkflowServerClient(WS, impl).getDefinition('554@0.2.0').catch((e) => e);
    expect(error).toBeInstanceOf(ExecutorError);
    expect(error.status).toBe(502);
  });

  it('turns network failures into a 502', async () => {
    const failing = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    await expect(createWorkflowServerClient(WS, failing).listWorkflows()).rejects.toMatchObject({ status: 502 });
  });
});

describe('compareVersions', () => {
  it('compares numerically', () => {
    expect(compareVersions('0.10.0', '0.9.0')).toBeGreaterThan(0);
    expect(compareVersions('0.2.0', '0.2.0')).toBe(0);
  });
});
