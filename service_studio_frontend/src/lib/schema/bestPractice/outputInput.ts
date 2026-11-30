import { z } from 'zod';
// Should these two lines be deleted, as the file does not use them?
import { inputStateSchema } from '$lib/schema/workflow/input-state';
import { outputStateSchema } from '$lib/schema/workflow/output-state';
import { stateSchema } from '$lib/schema/workflow/states';


export const outputInputSchema = z.array(stateSchema).superRefine((items, ctx) => {
	for (let i = 1; i < items.length; i++) {
		const prev = items[i-1];
		const current = items[i];

		if (current.state_type === 'input' && prev.state_type != 'output') {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: [i],
				mesage: `${current.state_type} should be preceeded by an output`,
			});
		}
	}
	});

