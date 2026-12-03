import { getExecutor } from '$lib/server/executor';
import { respond } from '$lib/server/executor/respond';
import type { RequestHandler } from './$types';

// `id` may be a definition id/slug or a run id (resolved to its definition).
export const GET: RequestHandler = ({ params }) => respond(() => getExecutor().getWorkflowDefinition(params.id));
