import type { WorkflowSummary } from '$lib/types';
import {
  definitionIdFromRunId,
  numericWorkflowId,
  toActiveRun,
  toRunState,
  type EngineStartWorkflowRequest,
  type EngineWorkflowListResponse,
  type EngineWorkflowResponse
} from './engine-mappers';
import { requestJson } from './http';
import { ExecutorError, type Executor } from './types';
import type { WorkflowServerClient } from './workflow-server';

// The deployed Workflow Execution Engine (FastAPI over Temporal; docs at
// `<EXECUTION_ENGINE_URL>/docs`):
//
//   POST /api/workflows                      start, from {workflow_id} or {definition}
//   GET  /api/workflows/{execution_id}       state
//   POST /api/workflows/{execution_id}/input submit {token, value}
//   POST /api/workflows/{execution_id}/cancel
//   GET  /api/executions?status_filter=…     list runs
//
// Definitions come from the Workflow Server (see workflow-server.ts). Runs
// are started by the Workflow Server's numeric id plus version, so the engine
// loads the same definition the app shows; a raw definition is sent only when
// no numeric id can be found for it.

const SERVICE = 'workflow execution engine';
const ACTIVE_RUN_LIMIT = 100;

export interface EngineExecutorOptions {
  baseUrl: string;
  workflowServer: WorkflowServerClient;
  fetchImpl?: typeof fetch;
}

// Run id → the definition key it was started from, so the graph view can
// fetch the definition for a run. Pinned to globalThis to survive HMR; lost
// on restart, after which `definitionIdFromRunId` is the fallback.
const store = globalThis as unknown as { __engineRunDefinitions?: Map<string, string> };
const runDefinitions: Map<string, string> = (store.__engineRunDefinitions ??= new Map());

function matchesKey(summary: WorkflowSummary, key: string): boolean {
  return [summary.id, summary.slug, summary.workflow_id, summary.name].some((v) => v !== undefined && String(v) === key);
}

export function createEngineExecutor({ baseUrl, workflowServer, fetchImpl = fetch }: EngineExecutorOptions): Executor {
  const base = baseUrl.replace(/\/$/, '');
  const call = <T>(path: string, init?: RequestInit) => requestJson<T>(SERVICE, `${base}${path}`, init, fetchImpl);
  const runPath = (runId: string) => `/api/workflows/${encodeURIComponent(runId)}`;

  async function findSummary(key: string): Promise<WorkflowSummary | undefined> {
    try {
      return (await workflowServer.listWorkflows()).find((s) => matchesKey(s, key));
    } catch {
      return undefined;
    }
  }

  return {
    kind: 'engine',

    listWorkflows: () => workflowServer.listWorkflows(),

    async getWorkflowDefinition(idOrRunId) {
      const remembered = runDefinitions.get(idOrRunId);
      if (remembered) return workflowServer.getDefinition(remembered);
      try {
        return await workflowServer.getDefinition(idOrRunId);
      } catch (error) {
        const embedded = definitionIdFromRunId(idOrRunId);
        if (error instanceof ExecutorError && error.status === 404 && embedded) {
          return workflowServer.getDefinition(embedded);
        }
        throw error;
      }
    },

    async startRun(workflowKey) {
      const [workflowId, pinnedVersion] = workflowKey.split('@');
      const summary = await findSummary(workflowId);
      let numericId =
        numericWorkflowId(workflowId) ?? numericWorkflowId(summary?.workflow_id) ?? numericWorkflowId(summary?.id);

      const body: EngineStartWorkflowRequest = {};
      if (numericId === null) {
        const definition = await workflowServer.getDefinition(summary?.id ?? workflowKey);
        numericId = numericWorkflowId((definition as unknown as Record<string, unknown>).workflow_id);
        if (numericId === null) body.definition = definition as unknown as Record<string, unknown>;
      }
      // Temporary: the engine can't yet work out a workflow's version itself,
      // so look it up on the Workflow Server and send it with the id.
      let definitionKey = summary?.id ?? workflowKey;
      if (numericId !== null) {
        const ref = await workflowServer.resolveVersion(pinnedVersion ? `${numericId}@${pinnedVersion}` : String(numericId));
        body.workflow_id = ref.workflowId;
        body.version = ref.version;
        definitionKey = `${ref.workflowId}@${ref.version}`;
      }

      const start = (payload: EngineStartWorkflowRequest) =>
        call<EngineWorkflowResponse>('/api/workflows', { method: 'POST', body: JSON.stringify(payload) });

      let response: EngineWorkflowResponse;
      try {
        response = await start(body);
      } catch (error) {
        // The engine fetches `{workflow_id}` from its own Workflow Server and
        // currently fails to parse the Workflow/0.2 definitions it gets back
        // ("Failed to fetch workflow definition: ValidationError: Entry process
        // 'None' not found"). Retry with the definition inline, which it accepts.
        if (!(body.workflow_id !== undefined && isDefinitionFetchFailure(error))) throw error;
        const definition = await workflowServer.getDefinition(definitionKey);
        response = await start({ definition: definition as unknown as Record<string, unknown> });
      }
      runDefinitions.set(response.execution_id, definitionKey);
      return { workflow_id: response.execution_id };
    },

    async listActiveRuns() {
      const params = new URLSearchParams({ status_filter: 'Running', limit: String(ACTIVE_RUN_LIMIT) });
      const { workflows } = await call<EngineWorkflowListResponse>(`/api/executions?${params}`);
      return (workflows ?? []).map(toActiveRun);
    },

    async getRunState(runId) {
      return toRunState(await call<EngineWorkflowResponse>(runPath(runId)));
    },

    async submitRunInput(runId, token, value) {
      return toRunState(
        await call<EngineWorkflowResponse>(`${runPath(runId)}/input`, {
          method: 'POST',
          body: JSON.stringify({ token, value })
        })
      );
    },

    async cancelRun(runId, reason = '') {
      return toRunState(
        await call<EngineWorkflowResponse>(`${runPath(runId)}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason })
        })
      );
    }
  };
}

function isDefinitionFetchFailure(error: unknown): boolean {
  return (
    error instanceof ExecutorError &&
    error.status === 400 &&
    /failed to fetch workflow definition/i.test(error.message)
  );
}
