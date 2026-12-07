import type { ProblemMark } from '$lib/process-graph/process-graph-types';
import { stateTitle } from '$lib/process-graph/process-to-graph';
import type { StateRow } from '$lib/process-graph/state-rows';
import type { ProblemSeverity } from '$lib/schema/frontend/journey-problems';
import type { WorkingProcess } from '$lib/schema/frontend/working-process';
import type { JourneyProblem } from '$lib/schema/workflow/validate';

/*
	Gets the problems with a journey ready to show in an editor. Each editor finds its own errors and warnings and hands
	them over, so nothing here depends on whether the journey is a form or a service.
*/

// A problem with how serious it is and the id of the process it is in. Two processes can each have a state with the
// same code, so the code alone does not say which state is meant.
export type ListedProblem = {
	problem: JourneyProblem;
	severity: ProblemSeverity;
	processId: string;
};

// The words that name the state a problem is about: a label such as "Step 8", and the words of a link to it.
export type ProblemPlace = { label: string; linkText: string };

// The errors and the warnings found in one process.
export type ProcessProblems = {
	processId: string;
	errors: JourneyProblem[];
	warnings: JourneyProblem[];
};

/**
 * Joins the problems of every process into one list, with the errors of all of them before any warning.
 */
export function listProblems(found: ProcessProblems[]): ListedProblem[] {
	return [
		...found.flatMap(({ processId, errors }) =>
			errors.map((problem) => ({ problem, severity: 'error' as const, processId }))
		),
		...found.flatMap(({ processId, warnings }) =>
			warnings.map((problem) => ({ problem, severity: 'warning' as const, processId }))
		)
	];
}

/**
 * Names the state a problem is about by its step number, or by its title when it is not a numbered step, such as a
 * decision.
 */
export function problemPlace(
	process: WorkingProcess,
	rows: StateRow[],
	code: string
): ProblemPlace {
	const number = rows.find((row) => row.stateId === code)?.number;
	if (number !== undefined) return { label: `Step ${number}`, linkText: `Go to step ${number}` };
	const title = stateTitle(process.states[code], code);
	return { label: title, linkText: `Go to ${title}` };
}

/**
 * Makes a mark for the strip down the edge of the canvas for each problem that is about a state.
 */
export function problemMarks(
	problems: ListedProblem[],
	placeOf: (code: string) => ProblemPlace
): ProblemMark[] {
	return problems.flatMap(({ problem, severity }) =>
		problem.state
			? [
					{
						stateId: problem.state,
						severity,
						label: `${severity === 'error' ? 'Error' : 'Warning'} at ${placeOf(problem.state).label}: ${problem.title}`
					}
				]
			: []
	);
}
