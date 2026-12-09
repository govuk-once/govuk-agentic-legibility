import type { WorkflowSearchResult } from './types';

// Turns an MCP `tools/call` result into search results. The tool returns a
// list of `{workflow_id, version, id, description}`; depending on how the
// server is written that arrives as `structuredContent` (an array, or wrapped
// as `{result: [...]}` / `{workflows: [...]}` by FastMCP and friends), as one
// text block holding the JSON list, or as one text block per workflow. All of
// those are accepted; entries without an id or workflow_id are dropped.

type Json = Record<string, unknown>;

interface ToolResultLike {
  structuredContent?: unknown;
  content?: unknown;
  isError?: boolean;
}

function unwrapList(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    for (const key of ['result', 'results', 'workflows', 'items']) {
      const inner = (value as Json)[key];
      if (Array.isArray(inner)) return inner;
    }
  }
  return null;
}

function toResult(raw: unknown): WorkflowSearchResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Json;
  const workflowId = r.workflow_id ?? null;
  const slug = r.id ?? null;
  if ((workflowId === null || workflowId === '') && (slug === null || slug === '')) return null;
  const id = String(slug ?? workflowId);
  return {
    id,
    slug: id,
    workflow_id: workflowId === null ? '' : String(workflowId),
    version: r.version === undefined || r.version === null ? '' : String(r.version),
    description: typeof r.description === 'string' ? r.description : ''
  };
}

function parseText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function parseSearchResult(result: ToolResultLike): WorkflowSearchResult[] {
  if (result.isError) {
    const message = textBlocks(result.content).join(' ').trim();
    throw new Error(message || 'Workflow search tool returned an error');
  }

  let items = unwrapList(result.structuredContent);

  if (!items) {
    const texts = textBlocks(result.content);
    if (texts.length === 1) {
      const parsed = parseText(texts[0]);
      items = unwrapList(parsed) ?? (parsed && typeof parsed === 'object' ? [parsed] : null);
    } else {
      items = texts.map(parseText).filter((v) => v !== undefined);
    }
  }

  return (items ?? []).map(toResult).filter((r): r is WorkflowSearchResult => r !== null);
}

function textBlocks(content: unknown): string[] {
  if (!Array.isArray(content)) return [];
  return content
    .filter((block): block is { type: 'text'; text: string } => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text);
}
