import type { WorkingProcess } from '$lib/schema/frontend/working-process';

/**
 * Counts the steps and the branches of a process from its states. Every state that is not a decision or an end is a
 * numbered step on the graph, and every decision is a branch. The count is the same whether or not the error states
 * are shown, so the toolbar, a saved draft and the first draft page all give the same numbers.
 */
export function stepCounts(process: WorkingProcess): { steps: number; branches: number } {
	const types = Object.values(process.states).map((state) => state.state_type);
	return {
		steps: types.filter((type) => type !== 'choice' && type !== 'end').length,
		branches: types.filter((type) => type === 'choice').length
	};
}

/**
 * Counts the steps of every process, so a saved draft and the owner review give the size of the whole form or service.
 */
export function totalSteps(processes: Record<string, WorkingProcess>): number {
	return Object.values(processes).reduce((total, process) => total + stepCounts(process).steps, 0);
}
