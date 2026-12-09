import { describe, expect, it, vi } from 'vitest';
import type { ToolDef } from './tool-defs';

const hits = [
  { id: 'govuk.forms.554', slug: 'govuk.forms.554', workflow_id: '554', version: '0.2.0', description: 'Replace a lost VT9 MOT certificate.' },
  { id: 'govuk.forms.9001', slug: 'govuk.forms.9001', workflow_id: '9001', version: '0.1.0', description: 'Apply for an MOT tester licence.' }
];

vi.mock('$lib/server/workflow-search', () => ({
  DEFAULT_SEARCH_LIMIT: 10,
  getWorkflowSearch: () => ({ kind: 'mcp', search: async () => hits })
}));
vi.mock('$lib/server/executor', () => ({ getExecutor: () => ({}) }));
vi.mock('./run-turn', () => ({ createConversation: () => ({}), stepConversation: vi.fn() }));

const { selectWorkflowForGoal } = await import('./select-workflow');

type Step = NonNullable<Parameters<typeof selectWorkflowForGoal>[2]>['step'];

// A scripted "LLM": runs the given tool calls in order against the real tool defs.
function scripted(calls: Array<[string, unknown]>, seen: { prompt?: string; toolNames?: string[] } = {}): Step {
  return (async (_conversation: unknown, prompt: string, _system: string, tools: ToolDef[]) => {
    seen.prompt = prompt;
    seen.toolNames = tools.map((t) => t.name);
    const toolCalls = [];
    for (const [name, input] of calls) {
      const tool = tools.find((t) => t.name === name)!;
      toolCalls.push({ name, input, result: await tool.execute(input) });
    }
    return { text: '', toolCalls };
  }) as unknown as Step;
}

describe('selectWorkflowForGoal', () => {
  it('returns the workflow the agent chose from its search results', async () => {
    const seen: { prompt?: string; toolNames?: string[] } = {};
    const selection = await selectWorkflowForGoal('replace my lost MOT certificate', 'I run a garage', {
      step: scripted(
        [
          ['search_workflows', { query: 'replace lost MOT certificate' }],
          ['choose_workflow', { workflow_id: '554', reason: 'It replaces a lost VT9 certificate.' }]
        ],
        seen
      )
    });

    expect(seen.toolNames).toEqual(['search_workflows', 'choose_workflow', 'no_clear_match']);
    expect(seen.prompt).toContain('replace my lost MOT certificate');
    expect(seen.prompt).toContain('I run a garage');
    expect(selection.workflow?.workflow_id).toBe('554');
    expect(selection.reason).toBe('It replaces a lost VT9 certificate.');
    expect(selection.candidates.map((c) => c.workflow_id)).toEqual(['554', '9001']);
    expect(selection.trace.some((t) => t.summary === 'Selected Tool: search_workflows')).toBe(true);
  });

  it('refuses a workflow_id the search never returned', async () => {
    const selection = await selectWorkflowForGoal('anything', '', {
      step: scripted([
        ['search_workflows', { query: 'anything' }],
        ['choose_workflow', { workflow_id: '42', reason: 'made up' }]
      ])
    });
    expect(selection.workflow).toBeNull();
    expect(selection.reason).toBe('The agent did not choose a workflow.');
  });

  it('reports no clear match with the candidates', async () => {
    const selection = await selectWorkflowForGoal('MOT', '', {
      step: scripted([
        ['search_workflows', { query: 'MOT' }],
        ['no_clear_match', { reason: 'Several MOT services fit equally.' }]
      ])
    });
    expect(selection.workflow).toBeNull();
    expect(selection.reason).toBe('Several MOT services fit equally.');
    expect(selection.candidates).toHaveLength(2);
  });
});
