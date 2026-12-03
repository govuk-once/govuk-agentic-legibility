import { describe, expect, it, vi } from 'vitest';
import { parseSearchResult } from './parse';
import { createMcpSearch, mcpEndpoint, pickSearchTool, type McpClientLike } from './mcp';
import { createLocalSearch, rankWorkflows } from './local';
import { ExecutorError } from '$lib/server/executor/types';

// The search server's documented result: [{workflow_id: str, version: str, id: str, description: str}]
const hits = [
  { workflow_id: '554', version: '0.2.0', id: 'govuk.forms.554', description: 'Replace a lost or damaged VT9 MOT certificate.' },
  { workflow_id: '1', version: '0.1.0', id: 'dvla.change_of_address', description: 'Change the address on a driving licence.' }
];
const expected = hits.map((h) => ({ ...h, slug: h.id }));

describe('parseSearchResult', () => {
  it('reads structuredContent as a bare list', () => {
    expect(parseSearchResult({ structuredContent: hits })).toEqual(expected);
  });

  it('reads structuredContent wrapped as {result: [...]} (FastMCP list returns)', () => {
    expect(parseSearchResult({ structuredContent: { result: hits } })).toEqual(expected);
  });

  it('reads one text block holding the JSON list', () => {
    expect(parseSearchResult({ content: [{ type: 'text', text: JSON.stringify(hits) }] })).toEqual(expected);
  });

  it('reads one text block per workflow', () => {
    expect(parseSearchResult({ content: hits.map((h) => ({ type: 'text', text: JSON.stringify(h) })) })).toEqual(expected);
  });

  it('stringifies numeric workflow ids and drops entries with no id', () => {
    expect(parseSearchResult({ structuredContent: [{ workflow_id: 7, id: 'x' }, { description: 'orphan' }] })).toEqual([
      { id: 'x', slug: 'x', workflow_id: '7', version: '', description: '' }
    ]);
  });

  it('throws the tool error text when isError is set', () => {
    expect(() => parseSearchResult({ isError: true, content: [{ type: 'text', text: 'index unavailable' }] })).toThrow(
      'index unavailable'
    );
  });
});

describe('mcpEndpoint', () => {
  it('appends /mcp unless already present', () => {
    expect(String(mcpEndpoint('http://search.test'))).toBe('http://search.test/mcp');
    expect(String(mcpEndpoint('http://search.test/'))).toBe('http://search.test/mcp');
    expect(String(mcpEndpoint('http://search.test/mcp'))).toBe('http://search.test/mcp');
  });
});

describe('pickSearchTool', () => {
  it('picks the tool taking `query`, preferring one named like search', () => {
    expect(
      pickSearchTool([
        { name: 'health', inputSchema: { properties: {} } },
        { name: 'lookup', inputSchema: { properties: { query: {} } } },
        { name: 'search_workflows', inputSchema: { properties: { query: {}, limit: {} } } }
      ])
    ).toBe('search_workflows');
    expect(pickSearchTool([{ name: 'health' }])).toBeNull();
  });
});

function fakeClient(overrides: Partial<McpClientLike> = {}): McpClientLike & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    listTools: async () => ({ tools: [{ name: 'search_workflows', inputSchema: { properties: { query: {}, limit: {} } } }] }),
    callTool: async (params) => {
      calls.push(params);
      return { structuredContent: hits };
    },
    close: async () => {},
    ...overrides
  };
}

describe('createMcpSearch', () => {
  it('discovers the tool once and calls it with {query, limit}', async () => {
    const client = fakeClient();
    const connect = vi.fn(async () => client);
    const search = createMcpSearch({ baseUrl: 'http://search.test', connect });

    expect(await search.search('mot certificate', 5)).toEqual(expected);
    await search.search('address');
    expect(connect).toHaveBeenCalledTimes(1);
    expect(client.calls).toEqual([
      { name: 'search_workflows', arguments: { query: 'mot certificate', limit: 5 } },
      { name: 'search_workflows', arguments: { query: 'address', limit: 10 } }
    ]);
  });

  it('uses an explicit tool name without listing tools', async () => {
    const client = fakeClient({ listTools: async () => Promise.reject(new Error('should not list')) });
    const search = createMcpSearch({ baseUrl: 'http://s', toolName: 'find', connect: async () => client });
    await search.search('x', 100);
    expect(client.calls).toEqual([{ name: 'find', arguments: { query: 'x', limit: 50 } }]);
  });

  it('reconnects after a failed call and reports failures as 502', async () => {
    let attempt = 0;
    const connect = vi.fn(async () =>
      fakeClient({
        callTool: async () => {
          attempt++;
          if (attempt === 1) throw new Error('socket hang up');
          return { structuredContent: hits };
        }
      })
    );
    const search = createMcpSearch({ baseUrl: 'http://s', connect });
    await expect(search.search('x')).rejects.toMatchObject({ status: 502, message: 'Workflow search failed: socket hang up' });
    expect(await search.search('x')).toEqual(expected);
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('fails clearly when the server has no query tool', async () => {
    const search = createMcpSearch({
      baseUrl: 'http://s',
      connect: async () => fakeClient({ listTools: async () => ({ tools: [] }) })
    });
    const error = await search.search('x').catch((e) => e);
    expect(error).toBeInstanceOf(ExecutorError);
    expect(error.message).toMatch(/no tool taking a `query`/);
  });
});

describe('local search', () => {
  const workflows = [
    { id: 'govuk.forms.554', workflow_id: 554, version: '0.2.0' },
    { id: 'dvla.change_of_address', workflow_id: 1, version: '0.1.0', name: 'DVLA: Change of address' },
    { id: 'dwp.maternity_allowance_ma1_claim', workflow_id: 2, version: '0.1.0' }
  ];

  it('requires every word to match and ranks by matching fields', () => {
    expect(rankWorkflows(workflows, 'change address', 10).map((r) => r.id)).toEqual(['dvla.change_of_address']);
    expect(rankWorkflows(workflows, 'maternity', 10).map((r) => r.workflow_id)).toEqual(['2']);
    expect(rankWorkflows(workflows, 'passport', 10)).toEqual([]);
  });

  it('returns the first `limit` workflows for an empty query', async () => {
    const search = createLocalSearch(async () => workflows);
    expect((await search.search('', 2)).map((r) => r.id)).toEqual(['govuk.forms.554', 'dvla.change_of_address']);
  });
});
