import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/server/workflow-search', () => ({ DEFAULT_SEARCH_LIMIT: 10, getWorkflowSearch: () => ({}) }));
vi.mock('$lib/server/executor', () => ({ getExecutor: () => ({}) }));

const { buildChatTools } = await import('./tools');
const { buildAgenticTools } = await import('./agentic-tools');
const { SYSTEM_PROMPT } = await import('./system-prompt');

const ctx = { getSessionState: () => null, updateSessionState: () => {}, trace: () => {} };

describe('chat agent tools', () => {
  it('finds workflows through search_workflows, not the full listing', () => {
    const names = buildChatTools(ctx).map((t) => t.name);
    expect(names).toContain('search_workflows');
    expect(names).not.toContain('list_available_workflows');
    expect(names).not.toContain('escalate_to_human');
  });

  it('is not told about tools it does not have', () => {
    expect(SYSTEM_PROMPT).not.toContain('list_available_workflows');
  });

  it('leaves the autonomous agent tool set unchanged', () => {
    const names = buildAgenticTools(ctx).map((t) => t.name);
    expect(names).toContain('list_available_workflows');
    expect(names).toContain('escalate_to_human');
  });
});
