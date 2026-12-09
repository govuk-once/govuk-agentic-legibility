import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { ExecutorError } from '$lib/server/executor/types';
import { parseSearchResult } from './parse';
import { clampLimit, type WorkflowSearch } from './types';

// MCP client for the workflow search server (Streamable HTTP at
// `<WORKFLOW_SEARCH_URL>/mcp`). The search tool takes `query: str, limit: int`.
// Its name isn't fixed yet, so unless WORKFLOW_SEARCH_TOOL names it, the
// client picks it from `tools/list`: the tool whose input schema has a
// `query` property (preferring one named like "search").
//
// One connection is kept open and reused; if a call fails the connection is
// dropped and the next search reconnects.

export interface McpSearchOptions {
  baseUrl: string;
  toolName?: string;
  /** For tests: supplies a connected client instead of opening a real one. */
  connect?: () => Promise<McpClientLike>;
}

export interface McpClientLike {
  listTools(): Promise<{ tools: Array<{ name: string; inputSchema?: { properties?: Record<string, unknown> } }> }>;
  callTool(params: { name: string; arguments: Record<string, unknown> }): Promise<unknown>;
  close(): Promise<void>;
}

export function mcpEndpoint(baseUrl: string): URL {
  const trimmed = baseUrl.replace(/\/$/, '');
  return new URL(trimmed.endsWith('/mcp') ? trimmed : `${trimmed}/mcp`);
}

async function connectHttp(baseUrl: string): Promise<McpClientLike> {
  const client = new Client({ name: 'alt-frontends', version: '0.0.1' });
  await client.connect(new StreamableHTTPClientTransport(mcpEndpoint(baseUrl)));
  return client as unknown as McpClientLike;
}

export function pickSearchTool(tools: Awaited<ReturnType<McpClientLike['listTools']>>['tools']): string | null {
  const withQuery = tools.filter((t) => t.inputSchema?.properties && 'query' in t.inputSchema.properties);
  const preferred = withQuery.find((t) => /search/i.test(t.name)) ?? withQuery[0];
  return preferred?.name ?? null;
}

export function createMcpSearch({ baseUrl, toolName, connect = () => connectHttp(baseUrl) }: McpSearchOptions): WorkflowSearch {
  let session: Promise<{ client: McpClientLike; tool: string }> | null = null;

  function open() {
    session ??= (async () => {
      const client = await connect();
      const tool = toolName || pickSearchTool((await client.listTools()).tools);
      if (!tool) {
        await client.close().catch(() => {});
        throw new ExecutorError(502, 'Workflow search server exposes no tool taking a `query` argument');
      }
      return { client, tool };
    })();
    return session;
  }

  function reset(client?: McpClientLike) {
    session = null;
    client?.close().catch(() => {});
  }

  return {
    kind: 'mcp',
    async search(query, limit) {
      let current: { client: McpClientLike; tool: string } | undefined;
      try {
        current = await open();
        const result = await current.client.callTool({
          name: current.tool,
          arguments: { query, limit: clampLimit(limit) }
        });
        return parseSearchResult(result as Parameters<typeof parseSearchResult>[0]);
      } catch (error) {
        reset(current?.client);
        if (error instanceof ExecutorError) throw error;
        const reason = error instanceof Error ? error.message : String(error);
        throw new ExecutorError(502, `Workflow search failed: ${reason}`);
      }
    }
  };
}
