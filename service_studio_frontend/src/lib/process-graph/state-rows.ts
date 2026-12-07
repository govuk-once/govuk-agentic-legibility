import type { State } from '$lib/schema/workflow/process';
import type { ProcessNode } from '$lib/process-graph/process-graph-types';

/**
 * One line of the list of states beside the graph. It carries the number and the title, which are the same as
 * the box on the graph, and the kind of state, so an editor can choose to show a tag for it. A decision has no
 * number, because it is not a step.
 */
export type StateRow = {
	stateId: string;
	title: string;
	number?: number;
	stateType: State['state_type'];
};

/**
 * Turns the graph's nodes into the rows of the list, in the same order as the graph so the numbers
 * match. The numbered boxes and the decision diamonds are listed. An end dot is left out, and is chosen on the
 * graph itself. Reading the nodes and not the process keeps the list and the graph from disagreeing about a title
 * or a number.
 */
export function stateRows(nodes: ProcessNode[]): StateRow[] {
	return nodes.flatMap((node): StateRow[] => {
		if (node.type === 'step') {
			return [
				{
					stateId: node.data.stateId,
					title: node.data.title,
					number: node.data.stepNumber,
					stateType: node.data.stateType
				}
			];
		}
		if (node.type === 'condition') {
			return [{ stateId: node.data.stateId, title: node.data.title, stateType: 'choice' }];
		}
		return [];
	});
}

/**
 * Names a state to a screen reader, such as "step 3: Your name" or "decision: Repeat question". The list and the move
 * arrows on the graph both use it, so a state is named the same way in each.
 */
export function stateLabel(row: Pick<StateRow, 'title' | 'number'>): string {
	return row.number === undefined ? `decision: ${row.title}` : `step ${row.number}: ${row.title}`;
}

/**
 * One state that a route can lead to, with the words that name it in a list of choices.
 */
export type TargetOption = { stateId: string; label: string };

/**
 * Lists every state that a route could lead to, in graph order, for a list of choices. A box is named by its
 * number and title, so two boxes with the same title can still be told apart, and a diamond or an end dot is
 * named by its shape and title. The start dot is left out because nothing leads back to it. Codes are not
 * shown, because they are for the schema and not for the person.
 */
export function targetOptions(nodes: ProcessNode[]): TargetOption[] {
	return nodes.flatMap((node): TargetOption[] => {
		switch (node.type) {
			case 'step':
				return [
					{ stateId: node.data.stateId, label: `${node.data.stepNumber}. ${node.data.title}` }
				];
			case 'condition':
				return [{ stateId: node.data.stateId, label: `Decision: ${node.data.title}` }];
			case 'terminal':
				return node.data.stateId
					? [{ stateId: node.data.stateId, label: `End: ${node.data.title ?? node.data.label}` }]
					: [];
		}
	});
}
