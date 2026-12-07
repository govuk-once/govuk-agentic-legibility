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

// A problem with how serious it is.
export type ListedProblem = { problem: JourneyProblem; severity: ProblemSeverity };

// The words that name the state a problem is about: a label such as "Step 8", and the words of a link to it.
export type ProblemPlace = { label: string; linkText: string };

/**
 * Joins the errors and the warnings into one list, errors first.
 */
export function listProblems(
	errors: JourneyProblem[],
	warnings: JourneyProblem[]
): ListedProblem[] {
	return [
		...errors.map((problem) => ({ problem, severity: 'error' as const })),
		...warnings.map((problem) => ({ problem, severity: 'warning' as const }))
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
