import { getWorkflowSearch } from '$lib/server/workflow-search';
import { respond } from '$lib/server/executor/respond';
import type { RequestHandler } from './$types';

// Manual workflow search for the pickers: `?q=<text>&limit=<n>`. Fronts the
// search server's MCP tool (or the local stand-in), same-origin like the
// rest of /api/engine.
export const GET: RequestHandler = ({ url }) =>
  respond(() => getWorkflowSearch().search(url.searchParams.get('q') ?? '', Number(url.searchParams.get('limit')) || undefined));
