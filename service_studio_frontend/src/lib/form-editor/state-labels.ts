import type { ModuleIconName } from '$lib/modules/ModuleIcon.svelte';
import { moduleTileFor } from '$lib/modules/module-catalogue';
import type { WorkingState } from '$lib/schema/frontend/working-process';
import type { StepOutlineColours } from '$lib/process-graph/process-graph-types';
import type { AnswerDefinition } from '$lib/schema/workflow/input-state';
import type { State } from '$lib/schema/workflow/process';

/*
	The words a person sees for each kind of state in the form editor. The tags on the cards and the panel read
	them from here, so a state is called the same thing wherever it appears. Message is the plain word for output.
	Every other kind keeps the schema's own name, so a developer can match it to the file. Input is one of these,
	because a question in the module menu is made of one or more states and is not the same thing as an input.
*/

// The record is keyed by every kind of state, so adding a kind to the schema without a label here fails to compile.
export const stateLabels: Record<State['state_type'], string> = {
	input: 'Input',
	output: 'Message',
	choice: 'Decision',
	end: 'End',
	assign: 'Assign',
	wait: 'Wait',
	invoke: 'Invoke',
	api_call: 'API Call'
};

// The GOV.UK tag colour for each kind of state, so an input, a message and a decision can be told apart at a glance.
// The record is keyed by every kind of state, so adding a kind to the schema without a colour here fails to compile.
export const stateTagColours: Record<State['state_type'], string> = {
	input: 'blue',
	output: 'purple',
	choice: 'yellow',
	assign: 'grey',
	end: 'green',
	wait: 'orange',
	invoke: 'magenta',
	api_call: 'teal'
};

// The colour of the outline of each kind of box on the graph, so the kinds can be told apart there as they are by
// their tags. They are the GOV.UK palette colours that match each tag. A kind with no colour here, such as an
// invoke, keeps the usual light grey outline.
export const stateOutlineColours: StepOutlineColours = {
	input: '#1d70b8',
	output: '#4c2c92',
	api_call: '#28a197',
	wait: '#f47738',
	assign: '#505a5f'
};

// The icon of the basic shape for each kind of state that has one in the module menu, shown on the edit card of a
// state that was not added with a module. A kind with no icon here, such as an API call, has no basic shape.
export const stateIcons: Partial<Record<State['state_type'], ModuleIconName>> = {
	input: 'input',
	output: 'output',
	choice: 'decision'
};

/**
 * Gives the icon and the label at the top of a state's edit card. A state added with a module shows the module's
 * icon, so the module is recognised from the menu, and any other state shows the icon of its basic shape. The label
 * is always the kind of state and never the module's name, because every state of a module would otherwise share
 * one label.
 */
export function stateHeading(state: WorkingState): { icon?: ModuleIconName; label: string } {
	const group = state.metadata?.group;
	const tile = typeof group === 'string' ? moduleTileFor(group) : undefined;
	return { icon: tile?.key ?? stateIcons[state.state_type], label: stateLabels[state.state_type] };
}

// The words a person sees for each kind of answer an input can take. The record is keyed by every kind of answer,
// so adding a kind to the schema without a label here fails to compile.
export const answerKindLabels: Record<AnswerDefinition['kind'], string> = {
	string: 'Text',
	boolean: 'Yes or no',
	select_one: 'Choose one',
	select_many: 'Choose several',
	file_ref: 'File upload'
};
