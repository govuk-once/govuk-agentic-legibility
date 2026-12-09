import type { WorkflowDefinition } from '$lib/graph/fsm';
import type { ActiveWorkflowSummary, RunStateDTO, WorkflowSummary } from '$lib/types';

/**
 * Everything the app needs from a workflow executor. Two implementations:
 * `engine.ts` (the deployed Workflow Execution Engine + Workflow Server) and
 * `mock.ts` (the in-process stand-in, `pnpm dev:mock`). Browser code reaches
 * whichever is active through the `/api/engine/...` routes; server code calls
 * `getExecutor()` directly.
 */
export interface Executor {
  readonly kind: 'engine' | 'mock';
  listWorkflows(): Promise<WorkflowSummary[]>;
  /** Accepts a definition id/slug/numeric id, or a run id (resolved to the definition it runs). */
  getWorkflowDefinition(idOrRunId: string): Promise<WorkflowDefinition>;
  /** Returns the new run's id under durable_poc's `workflow_id` name. */
  startRun(workflowId: string): Promise<{ workflow_id: string }>;
  listActiveRuns(): Promise<ActiveWorkflowSummary[]>;
  getRunState(runId: string): Promise<RunStateDTO>;
  submitRunInput(runId: string, token: string, value: unknown): Promise<RunStateDTO>;
  cancelRun(runId: string, reason?: string): Promise<RunStateDTO>;
}

/** Carries an HTTP status so routes can answer with FastAPI's `{detail}` shape. */
export class ExecutorError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'ExecutorError';
  }
}
