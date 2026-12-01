import { z } from 'zod';

// Each workflow state is represented by a separate schema
import { inputStateSchema } from '$lib/schema/workflow/input-state';
import { apiCallStateSchema } from '$lib/schema/workflow/api-call-state';
import { choiceStateSchema } from '$lib/schema/workflow/choice-state';
import { invokeStateSchema } from '$lib/schema/workflow/invoke-state';
import { endStateSchema } from '$lib/schema/workflow/end-state';
import { assignStateSchema } from '$lib/schema/workflow/assign-state';
import { outputStateSchema } from '$lib/schema/workflow/output-state';
import { waitStateSchema } from '$lib/schema/workflow/wait-state';


/*
	The four simple states from sections 1.8, 1.11, 1.13 and 1.14 of the unified class structure
	document: output, assign, wait and end. Each is a strict object, so a key the document does not
	list is rejected.

	1. Every state accepts an optional name and metadata. The name
	   is the title shown to a person, and the metadata holds notes that only Service Studio reads at this time (future iterations of the executor may use some metadata).
	2. The document does not say which keys are required. A key is required here only when every
	   real example state includes it and the document gives no default for it.
	3. An output on the transcript channel needs a message, and an output on email or sms needs a
	   template, because the document says each channel reads a different one of the two.
	4. The return of an end state is a map of names to expressions, as the document says. A state that hands
	   nothing back leaves the key out, and null is refused.
*/

// The keys every state shares, baseStateFields, are in base-state-fields.ts. They cannot live in this file,
// because this file imports every state file, and a state file importing back from here makes a circular import.

// Any one of the eight states. Open question: should this be z.discriminatedUnion('state_type', ...)?
// It accepts the same states, but when a state is wrong it reports the real problem, such as a missing
// prompt, where z.union reports only "Invalid input". Those messages are sent back to the AI when an
// onboarding draft fails the check, so a clearer message may help it correct the draft.
export const stateSchema = z.union([
	inputStateSchema,
	outputStateSchema,
	assignStateSchema,
	waitStateSchema,
	endStateSchema,
	apiCallStateSchema,
	choiceStateSchema,
	invokeStateSchema,
]);


