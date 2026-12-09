import { z } from 'zod';
import { baseStateFields } from '$lib/schema/workflow/base-state-fields';
import { expressionSchema } from '$lib/schema/workflow/expression';

// How a process finished. The executor and the graph both read this to tell success from a failure.
export const completionStatusSchema = z.enum([
	'success',
	'cancelled',
	'failed',
	'offramp',
	'needs_attention'
]);

// The status of an end for a system problem. The executor may go to it without a route, so it is the only end that
// can be joined to nothing.
export const exceptionStatus: CompletionStatus = 'needs_attention';

// Finishes the process. A sub process hands its return value back to the state that invoked it.
export const endStateSchema = z.strictObject({
	state_type: z.literal('end'),
	...baseStateFields,
	status: completionStatusSchema,
	outcome: z.string().min(1).optional(),
	return: z.record(z.string(), expressionSchema).optional()
});

export type CompletionStatus = z.infer<typeof completionStatusSchema>;
export type EndState = z.infer<typeof endStateSchema>;
