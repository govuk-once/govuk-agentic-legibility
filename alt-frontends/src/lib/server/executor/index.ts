import { env } from '$env/dynamic/private';
import { createEngineExecutor } from './engine';
import { mockExecutor } from './mock';
import { ExecutorError, type Executor } from './types';
import { createWorkflowServerClient } from './workflow-server';

export { ExecutorError, type Executor } from './types';
export { listProfiles } from './profiles';

function requireUrl(name: 'EXECUTION_ENGINE_URL' | 'WORKFLOW_SERVER_URL'): string {
  const value = env[name];
  if (!value) throw new ExecutorError(500, `${name} is not set (see .env.example), or set EXECUTOR=mock`);
  return value;
}

/** `EXECUTOR=mock` (or the older `DURABLE_MOCK=1`) selects the in-process stand-in. */
export function isMockEnabled(): boolean {
  if (env.EXECUTOR) return env.EXECUTOR === 'mock';
  return env.DURABLE_MOCK === '1' || env.DURABLE_MOCK === 'true';
}

let engine: { key: string; executor: Executor } | null = null;

export function getExecutor(): Executor {
  if (isMockEnabled()) return mockExecutor;
  const baseUrl = requireUrl('EXECUTION_ENGINE_URL');
  const workflowServerUrl = requireUrl('WORKFLOW_SERVER_URL');
  const key = `${baseUrl}|${workflowServerUrl}`;
  if (engine?.key !== key) {
    engine = {
      key,
      executor: createEngineExecutor({ baseUrl, workflowServer: createWorkflowServerClient(workflowServerUrl) })
    };
  }
  return engine.executor;
}
