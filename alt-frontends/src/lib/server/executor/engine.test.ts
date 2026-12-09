import { beforeEach, describe, expect, it } from 'vitest';
import type { WorkflowDefinition } from '$lib/graph/fsm';
import type { WorkflowSummary } from '$lib/types';
import { createEngineExecutor } from './engine';
import { fakeFetch } from './test-helpers';
import { ExecutorError } from './types';
import type { WorkflowServerClient } from './workflow-server';

const ENGINE = 'http://engine.test';
const LATEST = '1.0.0';

function definition(id: string, workflowId?: number): WorkflowDefinition {
  return { id, workflow_id: workflowId, entry: 'main', processes: { main: { start: 'a', states: {} } } } as unknown as WorkflowDefinition;
}

function fakeWorkflowServer(summaries: WorkflowSummary[], defs: Record<string, WorkflowDefinition>): WorkflowServerClient & {
  requested: string[];
} {
  const requested: string[] = [];
  return {
    requested,
    listWorkflows: async () => summaries,
    getDefinition: async (key) => {
      requested.push(key);
      const def = defs[key.split('@')[0]];
      if (!def) throw new ExecutorError(404, `Workflow not found: ${key}`);
      return def;
    },
    resolveVersion: async (key) => {
      const [id, pinned] = key.split('@');
      return { workflowId: Number(id), version: pinned || LATEST };
    }
  };
}

const runningResponse = (executionId: string) => ({
  execution_id: executionId,
  status: 'Running',
  awaiting: { token: 't1', prompt: 'Name?', schema: { kind: 'text' } },
  transcript: []
});

beforeEach(() => {
  (globalThis as { __engineRunDefinitions?: Map<string, string> }).__engineRunDefinitions?.clear();
});

describe('engine executor', () => {
  it('starts a run by numeric Workflow Server id when the summary has one', async () => {
    const ws = fakeWorkflowServer([{ id: '2', slug: 'dvla.change_of_address' }], { '2': definition('dvla.change_of_address', 2) });
    const { impl, calls } = fakeFetch({ [`POST ${ENGINE}/api/workflows`]: { status: 201, body: runningResponse('exec-1') } });
    const executor = createEngineExecutor({ baseUrl: ENGINE, workflowServer: ws, fetchImpl: impl });

    expect(await executor.startRun('dvla.change_of_address')).toEqual({ workflow_id: 'exec-1' });
    expect(calls[0].body).toEqual({ workflow_id: 2, version: LATEST });

    // The run id now resolves to the definition it was started from.
    await executor.getWorkflowDefinition('exec-1');
    expect(ws.requested).toEqual([`2@${LATEST}`]);
  });

  it('reads the numeric id off the definition when the summary lacks one', async () => {
    const ws = fakeWorkflowServer([{ id: 'dwp.ma1' }], { 'dwp.ma1': definition('dwp.ma1', 7) });
    const { impl, calls } = fakeFetch({ [`POST ${ENGINE}/api/workflows`]: { status: 201, body: runningResponse('exec-2') } });
    await createEngineExecutor({ baseUrl: ENGINE, workflowServer: ws, fetchImpl: impl }).startRun('dwp.ma1');
    expect(calls[0].body).toEqual({ workflow_id: 7, version: LATEST });
  });

  it('sends a pinned version instead of looking up the latest', async () => {
    const ws = fakeWorkflowServer([{ id: '2' }], { '2': definition('dvla.change_of_address', 2) });
    const { impl, calls } = fakeFetch({ [`POST ${ENGINE}/api/workflows`]: { status: 201, body: runningResponse('exec-4') } });
    await createEngineExecutor({ baseUrl: ENGINE, workflowServer: ws, fetchImpl: impl }).startRun('2@0.1.0');
    expect(calls[0].body).toEqual({ workflow_id: 2, version: '0.1.0' });
  });

  it('falls back to sending the raw definition when there is no numeric id', async () => {
    const def = definition('local.only');
    const ws = fakeWorkflowServer([], { 'local.only': def });
    const { impl, calls } = fakeFetch({ [`POST ${ENGINE}/api/workflows`]: { status: 201, body: runningResponse('exec-3') } });
    await createEngineExecutor({ baseUrl: ENGINE, workflowServer: ws, fetchImpl: impl }).startRun('local.only');
    expect(calls[0].body).toEqual({ definition: def });
  });

  it('passes engine start errors through with their status', async () => {
    const ws = fakeWorkflowServer([{ id: '1' }], {});
    const { impl } = fakeFetch({ [`POST ${ENGINE}/api/workflows`]: { status: 502, body: { detail: 'Workflow server unreachable' } } });
    await expect(createEngineExecutor({ baseUrl: ENGINE, workflowServer: ws, fetchImpl: impl }).startRun('1')).rejects.toMatchObject({
      status: 502,
      message: 'Workflow server unreachable'
    });
  });

  it('gets, submits and cancels against /api/workflows/{execution_id}', async () => {
    const { impl, calls } = fakeFetch({
      [`GET ${ENGINE}/api/workflows/exec%2F1`]: { body: runningResponse('exec/1') },
      [`POST ${ENGINE}/api/workflows/exec%2F1/input`]: { body: { execution_id: 'exec/1', status: 'Running', transcript: [] } },
      [`POST ${ENGINE}/api/workflows/exec%2F1/cancel`]: { body: { execution_id: 'exec/1', status: 'Canceled' } }
    });
    const executor = createEngineExecutor({ baseUrl: `${ENGINE}/`, workflowServer: fakeWorkflowServer([], {}), fetchImpl: impl });

    expect((await executor.getRunState('exec/1')).awaiting?.token).toBe('t1');
    expect((await executor.submitRunInput('exec/1', 't1', 'Ada')).status).toBe('RUNNING');
    expect((await executor.cancelRun('exec/1', 'user left')).status).toBe('CANCELED');
    expect(calls[1].body).toEqual({ token: 't1', value: 'Ada' });
    expect(calls[2].body).toEqual({ reason: 'user left' });
  });

  it('lists running executions', async () => {
    const { impl, calls } = fakeFetch({
      [`GET ${ENGINE}/api/executions?status_filter=Running&limit=100`]: {
        body: { workflows: [{ execution_id: 'e1', workflow_type: 'SFSMWorkflow', status: 'Running', start_time: '2026-12-02T10:00:00Z' }] }
      }
    });
    const runs = await createEngineExecutor({ baseUrl: ENGINE, workflowServer: fakeWorkflowServer([], {}), fetchImpl: impl }).listActiveRuns();
    expect(runs).toEqual([{ id: 'e1', status: 'RUNNING', workflow_type: 'SFSMWorkflow', start_time: '2026-12-02T10:00:00Z' }]);
    expect(calls).toHaveLength(1);
  });

  it('resolves an unknown durable_poc-style run id to its embedded definition id', async () => {
    const ws = fakeWorkflowServer([], { 'dvla.change_of_address': definition('dvla.change_of_address', 2) });
    const executor = createEngineExecutor({ baseUrl: ENGINE, workflowServer: ws, fetchImpl: fakeFetch({}).impl });
    const def = await executor.getWorkflowDefinition('sfsm-dvla.change_of_address-8537ccb0');
    expect(def.id).toBe('dvla.change_of_address');
  });
});
