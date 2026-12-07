import { placeholderMessage, placeholderQuestion } from '$lib/schema/frontend/placeholders';

/*
	The words for each sort of problem a journey that is being edited can have. They are kept together here so they
	can be read and changed in one place, while validate.ts only finds the problems.

	1. The title names the problem in a list of problems, and the fix says what to do about it. A problem that is about
	   wording and not about how steps connect also has a short how to fix line, for the column of a list that otherwise
	   shows how to connect the steps.
	2. A title that counts something, such as the ways out of a decision that lead nowhere, is given the count. A title
	   that counts nothing leaves it unused.
*/

// The developer steps have problems of their own. They are named here so every sort of problem is listed in one place,
// but their words are kept with their checks in the editor's developer-checks.ts, because the schema must not import
// from the editor.
export type DeveloperProblemKind = 'not_connected' | 'body_name_not_saved' | 'wait_name_not_saved';

export type JourneyProblemKind =
	| 'no_start'
	| 'no_next'
	| 'way_out_leads_nowhere'
	| 'not_joined'
	| 'schema'
	| 'placeholder_question'
	| 'placeholder_message'
	| 'rule_to_confirm'
	| DeveloperProblemKind;

// Whether a problem stops a journey being passed on, which an error does, or is only worth finishing, which a warning
// is.
export type ProblemSeverity = 'error' | 'warning';

type ProblemWords = {
	title: (count: number) => string;
	fix: string;
	howToFix?: string;
};

// The schema writes its own words for what is wrong, so a problem it finds only has a title here, and the schema's
// words are its fix.
export const schemaProblemTitle = 'Does not match the schema';

// Keyed by every sort of problem but the schema's and the developer steps', so adding a sort without its words fails
// to compile.
type WordedProblemKind = Exclude<JourneyProblemKind, 'schema' | DeveloperProblemKind>;
const journeyProblemWords: Record<WordedProblemKind, ProblemWords> = {
	no_start: {
		title: () => 'No start',
		fix: 'Draw a line from the start dot to the first step.'
	},
	no_next: {
		title: () => 'No next step',
		fix: 'Add a next step, or make this the last step.'
	},
	way_out_leads_nowhere: {
		title: (count) => (count === 1 ? 'A way out leads nowhere' : `${count} ways out lead nowhere`),
		fix: 'Choose which step comes next for every answer.'
	},
	not_joined: {
		title: () => 'Not joined to the journey',
		fix: 'Connect a step to it, or delete it.'
	},
	placeholder_question: {
		title: () => 'Placeholder question',
		fix: `The question still says "${placeholderQuestion}". Replace it with the real question.`,
		howToFix: 'Update placeholder wording'
	},
	placeholder_message: {
		title: () => 'Placeholder message',
		fix: `The message still says "${placeholderMessage}". Replace it with the real wording.`,
		howToFix: 'Update placeholder wording'
	},
	rule_to_confirm: {
		title: (count) => (count === 1 ? 'Rule to be confirmed' : `${count} rules to be confirmed`),
		fix: 'Choose what the decision checks before each route.',
		howToFix: 'Update the placeholder rule'
	}
};

/**
 * Gives the sort of a problem with its title, fix and how to fix line, for the given count of what it counts.
 */
export function wordsFor(kind: WordedProblemKind, count = 1) {
	const words = journeyProblemWords[kind];
	return {
		kind,
		title: words.title(count),
		fix: words.fix,
		howToFix: words.howToFix
	};
}
