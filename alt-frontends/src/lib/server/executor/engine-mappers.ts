import type { ActiveWorkflowSummary, AwaitingInput, RunStateDTO, TranscriptEntry } from '$lib/types';
import { normaliseStatus } from '$lib/runs/status';

// Shapes from the Workflow Execution Engine's OpenAPI spec (`/openapi.json`,
// v0.1.0). `awaiting`, `current_state` and transcript entries are untyped
// objects there; their contents are the interpreter's `get_state` query, the
// same shapes durable_poc returned, so they map onto the existing app types.

export interface EngineWorkflowResponse {
  execution_id: string;
  status: string;
  current_state?: Record<string, unknown> | null;
  awaiting?: Record<string, unknown> | null;
  transcript?: Record<string, unknown>[];
  result?: unknown;
}

export interface EngineWorkflowSummary {
  execution_id: string;
  workflow_type: string;
  status: string | null;
  start_time: string;
  close_time?: string | null;
}

export interface EngineWorkflowListResponse {
  workflows: EngineWorkflowSummary[];
}

export interface EngineStartWorkflowRequest {
  workflow_id?: number | null;
  /** Workflow Server version to load; sent alongside `workflow_id`. */
  version?: string | null;
  server_url?: string | null;
  definition?: Record<string, unknown> | null;
}

export function toAwaiting(raw: Record<string, unknown> | null | undefined): AwaitingInput | null {
  if (!raw || typeof raw.token !== 'string' || !raw.token) return null;
  return {
    ...raw,
    token: raw.token,
    prompt: typeof raw.prompt === 'string' ? raw.prompt : '',
    schema: (raw.schema as AwaitingInput['schema']) ?? { kind: 'text' }
  } as AwaitingInput;
}

export function toTranscriptEntry(raw: Record<string, unknown>, index: number): TranscriptEntry {
  const message = raw.message ?? raw.text ?? '';
  return {
    step: typeof raw.step === 'number' ? raw.step : index,
    timestamp: typeof raw.timestamp === 'string' ? raw.timestamp : '',
    message: typeof message === 'string' ? message : JSON.stringify(message)
  };
}

export function toRunState(response: EngineWorkflowResponse): RunStateDTO {
  return {
    workflow_id: response.execution_id,
    status: normaliseStatus(response.status),
    awaiting: toAwaiting(response.awaiting),
    transcript: (response.transcript ?? []).map(toTranscriptEntry),
    current_state: response.current_state ?? null,
    result: response.result ?? null
  };
}

export function toActiveRun(summary: EngineWorkflowSummary): ActiveWorkflowSummary {
  return {
    id: summary.execution_id,
    status: normaliseStatus(summary.status),
    workflow_type: summary.workflow_type,
    start_time: summary.start_time
  };
}

/** Numeric Workflow Server id for a definition key, if one can be read off it. */
export function numericWorkflowId(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return null;
}

/**
 * Definition id embedded in a run id, used only as a fallback when this
 * server didn't start the run itself (or has restarted since). Workflow
 * Server definitions name runs via `executor.workflow_id_template`, e.g.
 * `forms-554-{{id}}`; durable_poc named them `sfsm-<definition id>-<hex>`.
 */
export function definitionIdFromRunId(runId: string): string | null {
  return /^forms-(\d+)-/.exec(runId)?.[1] ?? /^sfsm-(.+)-[0-9a-f]{6,}$/.exec(runId)?.[1] ?? null;
}
