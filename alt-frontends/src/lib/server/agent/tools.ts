import { buildBaseToolDefs, type ToolContext, type ToolDef } from './tool-defs';

// Tools the chat agent doesn't get. `list_available_workflows` returns every
// workflow on the Workflow Server (hundreds of meaningless `govuk.forms.*`
// ids), so the chat agent finds workflows only through `search_workflows`.
const EXCLUDED_FROM_CHAT = new Set(['list_available_workflows']);

// Chat tool set (used by /chat and, via /api/chat, /voice): the base tools —
// including `search_workflows` over the workflow search MCP server — minus
// the full workflow listing, and with no escalate_to_human.
export function buildChatTools(ctx: ToolContext): ToolDef[] {
  return buildBaseToolDefs(ctx).filter((tool) => !EXCLUDED_FROM_CHAT.has(tool.name));
}
