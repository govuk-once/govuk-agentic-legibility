import { cancelRun, createRun, MockInputError, runs, runState, submitInput } from '$lib/server/mock-executor/engine';
import { findDefinition, loadDefinitions, seedRunsFromCheckpoints } from '$lib/server/mock-executor/definitions';
import type { MockRun } from '$lib/server/mock-executor/engine';
import { ExecutorError, type Executor } from './types';

// The in-process stand-in executor (`pnpm dev:mock`): durable_poc's
// interpreter ported to TypeScript, walking the `*_schema.json` definitions
// from the durable_poc checkout. Runs live only as long as the dev server.

function getRun(runId: string): MockRun {
  seedRunsFromCheckpoints();
  const run = runs.get(runId);
  if (!run) throw new ExecutorError(404, `Run not found: ${runId}`);
  return run;
}

export const mockExecutor: Executor = {
  kind: 'mock',

  async listWorkflows() {
    return loadDefinitions().map(({ id, slug, name, workflow_id, version }) => ({ id, slug, name, workflow_id, version }));
  },

  async getWorkflowDefinition(idOrRunId) {
    seedRunsFromCheckpoints();
    const definition = findDefinition(idOrRunId);
    if (!definition) throw new ExecutorError(404, `Workflow not found: ${idOrRunId}`);
    return definition;
  },

  async startRun(workflowId) {
    const definition = findDefinition(workflowId);
    if (!definition) throw new ExecutorError(502, `Workflow not found: ${workflowId}`);
    return { workflow_id: createRun(definition).id };
  },

  async listActiveRuns() {
    seedRunsFromCheckpoints();
    return [...runs.values()].filter((run) => run.status === 'RUNNING').map((run) => ({ id: run.id, status: run.status }));
  },

  async getRunState(runId) {
    return runState(getRun(runId));
  },

  async submitRunInput(runId, token, value) {
    const run = getRun(runId);
    try {
      submitInput(run, token, value);
    } catch (error) {
      if (error instanceof MockInputError) throw new ExecutorError(409, error.message);
      throw error;
    }
    return runState(run);
  },

  async cancelRun(runId, reason) {
    const run = getRun(runId);
    cancelRun(run, reason);
    return runState(run);
  }
};
