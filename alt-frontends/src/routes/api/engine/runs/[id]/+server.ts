import { getExecutor } from '$lib/server/executor';
import { respond } from '$lib/server/executor/respond';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params }) => respond(() => getExecutor().getRunState(params.id));
