import type { WorkflowDefinition } from '$lib/graph/fsm';
import type { WorkflowSummary } from '$lib/types';
import { requestJson } from './http';
import { ExecutorError } from './types';

// Client for the Workflow Server — the definition catalogue the engine itself
// loads from when started with `{workflow_id}`. The engine has no endpoint
// for listing or reading definitions, so the app reads them from here.
//
//   GET /api/v1/workflows?limit&start_workflow_id&start_version
//       → { workflows: [{workflow_id, id, version}], next_key: {workflow_id, version} | null }
//   GET /api/v1/workflows/{workflow_id}            → { workflow_id, versions: [...] }
//   GET /api/v1/workflows/{workflow_id}/{version}  → definition, `processes` as refs
//   GET /api/v1/processes/{process_id}/{version}   → one process
//
// Lookups take the numeric `workflow_id` only (a slug is a 422), so slugs such
// as `govuk.forms.554` are resolved through the list first. `processes`
// arrive as `[{process_id, version}]` references; they're assembled into the
// `{ [process_id]: process }` map the graph view and agent tools expect, the
// same way the engine's load-definition activity does.

const SERVICE = 'workflow server';
const PAGE_SIZE = 100; // the server's maximum
const MAX_PAGES = 100;
const LIST_TTL_MS = 60_000;

type Fetch = typeof fetch;
type Json = Record<string, unknown>;

interface ListEntry {
  workflow_id: number;
  id: string;
  version: string;
}

interface ListPage {
  workflows?: ListEntry[];
  next_key?: { workflow_id: number; version: string } | null;
}

export interface WorkflowServerClient {
  listWorkflows(): Promise<WorkflowSummary[]>;
  /** `key` is a numeric workflow id or a slug, optionally pinned with `@<version>`. */
  getDefinition(key: string): Promise<WorkflowDefinition>;
  /**
   * The numeric id and version `key` refers to: the pinned `@<version>` if
   * given, else the newest. The engine needs both to start a run.
   */
  resolveVersion(key: string): Promise<WorkflowRef>;
}

export interface WorkflowRef {
  workflowId: number;
  version: string;
}

/** Numeric-aware semver-ish comparison: `0.10.0` sorts after `0.9.0`. */
export function compareVersions(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true });
}

export function createWorkflowServerClient(baseUrl: string, fetchImpl: Fetch = fetch): WorkflowServerClient {
  const base = baseUrl.replace(/\/$/, '');
  const get = <T>(path: string) => requestJson<T>(SERVICE, `${base}${path}`, {}, fetchImpl);
  let cache: { at: number; entries: ListEntry[] } | null = null;

  /** Every workflow, latest version only, following `next_key` across pages. */
  async function listEntries(): Promise<ListEntry[]> {
    if (cache && Date.now() - cache.at < LIST_TTL_MS) return cache.entries;

    const latest = new Map<number, ListEntry>();
    let params = new URLSearchParams({ limit: String(PAGE_SIZE) });
    for (let page = 0; page < MAX_PAGES; page++) {
      const { workflows = [], next_key } = await get<ListPage>(`/api/v1/workflows?${params}`);
      for (const entry of workflows) {
        const seen = latest.get(entry.workflow_id);
        if (!seen || compareVersions(entry.version, seen.version) > 0) latest.set(entry.workflow_id, entry);
      }
      if (!next_key) break;
      params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        start_workflow_id: String(next_key.workflow_id),
        start_version: next_key.version
      });
    }

    const entries = [...latest.values()];
    cache = { at: Date.now(), entries };
    return entries;
  }

  async function resolveNumericId(key: string): Promise<number> {
    if (/^\d+$/.test(key)) return Number(key);
    const entry = (await listEntries()).find((e) => e.id === key);
    if (!entry) throw new ExecutorError(404, `Workflow not found: ${key}`);
    return entry.workflow_id;
  }

  async function latestVersion(workflowId: number): Promise<string> {
    const { versions = [] } = await get<{ versions?: string[] }>(`/api/v1/workflows/${workflowId}`);
    const [newest] = [...versions].sort((a, b) => compareVersions(b, a));
    if (!newest) throw new ExecutorError(404, `Workflow ${workflowId} has no versions`);
    return newest;
  }

  async function assemble(definition: Json): Promise<WorkflowDefinition> {
    const processes = definition.processes;
    if (!Array.isArray(processes)) return definition as unknown as WorkflowDefinition;

    const assembled: Record<string, unknown> = {};
    for (const ref of processes as Json[]) {
      const processId = ref?.process_id;
      const version = ref?.version;
      if (!processId || !version) {
        throw new ExecutorError(502, `Workflow server returned a malformed process reference: ${JSON.stringify(ref)}`);
      }
      const process = await get<Json>(
        `/api/v1/processes/${encodeURIComponent(String(processId))}/${encodeURIComponent(String(version))}`
      );
      if (process.process_id !== undefined && process.process_id !== processId) {
        throw new ExecutorError(502, `Expected process '${processId}' but the workflow server returned '${process.process_id}'`);
      }
      assembled[String(processId)] = process;
    }
    return { ...definition, processes: assembled } as unknown as WorkflowDefinition;
  }

  async function resolveRef(key: string): Promise<WorkflowRef> {
    const [idPart, pinnedVersion] = key.split('@');
    const workflowId = await resolveNumericId(idPart);
    return { workflowId, version: pinnedVersion || (await latestVersion(workflowId)) };
  }

  /** Workflow Server 404/422 → a 404 naming the key the caller asked for. */
  async function notFoundAs<T>(key: string, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof ExecutorError && (error.status === 404 || error.status === 422)) {
        throw new ExecutorError(404, `Workflow not found: ${key}`);
      }
      throw error;
    }
  }

  return {
    async listWorkflows() {
      return (await listEntries()).map(({ workflow_id, id, version }) => ({ id, slug: id, workflow_id, version }));
    },

    resolveVersion: (key) => notFoundAs(key, () => resolveRef(key)),

    getDefinition: (key) =>
      notFoundAs(key, async () => {
        const { workflowId, version } = await resolveRef(key);
        return assemble(await get<Json>(`/api/v1/workflows/${workflowId}/${encodeURIComponent(version)}`));
      })
  };
}
