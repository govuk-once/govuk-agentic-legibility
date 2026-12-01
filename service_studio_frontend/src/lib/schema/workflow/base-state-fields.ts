import { z } from 'zod';
import { metadataSchema } from '$lib/schema/workflow/primitives';

/*
	These keys sit in their own file, not in states.ts, to avoid a circular import. states.ts imports every
	state file to build the list of all states, and every state file needs these keys. If the state files
	imported them from states.ts, each file would be waiting on the other when the app loads, and a state
	schema would be built before these keys existed. Zod then fails on the missing value and the build stops.
	Importing them from here, a file that imports no state, keeps the loading order one way.
*/

/**
 * The keys of the BaseState class in section 1.7 of the unified class structure document that every state
 * shares: the optional title and the notes. Each state schema spreads these in, so they are described once.
 * The document names the state type key state_type, as a field of BaseState. Each state gives it its own fixed value,
 * so it is written in each state schema and not here.
 */
export const baseStateFields = {
	name: z.string().min(1).optional(),
	metadata: metadataSchema.optional()
};
