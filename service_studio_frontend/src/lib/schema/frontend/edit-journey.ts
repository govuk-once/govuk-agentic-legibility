import {
	addState,
	removeUnreachableStates,
	setStart,
	uniqueStateCode
} from '$lib/schema/frontend/edit-process';
import { hasNext, replaceState } from '$lib/schema/frontend/edit-state';
import {
	defaultEndStatus,
	placeholderInput,
	placeholderOutput,
	undecidedRule
} from '$lib/schema/frontend/placeholders';
import type {
	WorkingChoice,
	WorkingProcess,
	WorkingState
} from '$lib/schema/frontend/working-process';
import { routesOf } from '$lib/schema/frontend/routes';

/*
	The changes a person makes to the journey on the canvas: drawing a line, ending the journey at a step,
	adding a step and adding a branch. They are written for the unified schema, where a step continues to one
	next state.

	1. A step has one next state, so a second line from a step does not add a second route. It puts a
	   decision after the step, with the old route and the new one as its two ways on. The decision starts
	   with the placeholder rule, which is worked out later. A step with nothing after it takes its first
	   line as its next.
	2. A step that only continues to an end counts as a step that ends the journey. A new line from it
	   replaces that end, because the end only showed where the step finished and the step now continues elsewhere.
	3. A decision gets a new way on as a new rule placed before its default, which stays the way it took when
	   no rule matches. A decision with a way on that leads nowhere yet gives the line to that way on instead.
	4. Nothing here checks the result. The whole journey is checked once, before it is passed on.
*/

export type EditResult =
	{ ok: true; process: WorkingProcess; code?: string } | { ok: false; reason: string };

// The names a new state is given before they are made unique within the process.
const newStepCode = 'new_step';
const newEndCode = 'new_end';
const newDecisionCode = 'new_decision';

/**
 * Returns the part of the process that leads on from a set of states, as a single state to continue to. One
 * target is continued to directly. Two or more become a decision, with a placeholder rule for every target
 * but the last, which is the way taken when no rule matches. The result carries the name of the state to
 * continue to.
 */
function routeToTargets(
	process: WorkingProcess,
	targets: string[]
): { process: WorkingProcess; entry: string } {
	if (targets.length === 1) return { process, entry: targets[0] };

	const decision: WorkingState = {
		state_type: 'choice',
		rules: targets.slice(0, -1).map((next) => ({ when: { ...undecidedRule }, next })),
		default: targets[targets.length - 1]
	};
	const added = addState(process, newDecisionCode, decision);
	return { process: added.process, entry: added.code };
}

/**
 * Returns a copy of a decision with one more state to lead to. A way out that leads nowhere yet is used first,
 * the rules in order and then the default, so a way out that lost its state takes the new line and keeps its
 * rule. When every way out leads somewhere, the state is added as a new rule placed before the default.
 */
function withWayOut(choice: WorkingChoice, target: string): WorkingChoice {
	const emptyRule = choice.rules.findIndex((rule) => rule.next === undefined);
	if (emptyRule >= 0) {
		return {
			...choice,
			rules: choice.rules.map((rule, index) =>
				index === emptyRule ? { ...rule, next: target } : rule
			)
		};
	}
	if (choice.default === undefined) return { ...choice, default: target };

	return { ...choice, rules: [...choice.rules, { when: { ...undecidedRule }, next: target }] };
}

/**
 * Draws a line from one state to another. A decision takes it as a way out, which is a new rule before its
 * default unless one of its ways out leads nowhere yet. A step that
 * only ends the journey is given the new state in place of its end, and any other step is given a decision
 * with its old route and the new one. The result says why when the line cannot be drawn, in words a person
 * can read, so a graph can use the same answer to refuse a line while it is being dragged.
 */
export function drawLine(
	process: WorkingProcess,
	sourceCode: string,
	targetCode: string
): EditResult {
	const source = process.states[sourceCode];

	// Both ends must be states of this process.
	if (!source || !(targetCode in process.states))
		return { ok: false, reason: 'A line must join two steps.' };
	if (sourceCode === targetCode) return { ok: false, reason: 'A step cannot continue to itself.' };
	if (source.state_type === 'end') return { ok: false, reason: 'An end has nowhere to go.' };

	// A route that already leads there would only be repeated.
	if (
		routesOf(source).some(
			(route) => route.target === targetCode && ['next', 'rule', 'default'].includes(route.kind)
		)
	) {
		return { ok: false, reason: 'There is already a line between those two.' };
	}

	if (source.state_type === 'choice') {
		return { ok: true, process: replaceState(process, sourceCode, withWayOut(source, targetCode)) };
	}
	if (!hasNext(source)) return { ok: false, reason: 'That step cannot start a line.' };

	// A step with nothing after it yet takes the new line as its next.
	if (source.next === undefined) {
		return {
			ok: true,
			process: replaceState(process, sourceCode, { ...source, next: targetCode })
		};
	}

	// A step that only ends the journey gives up its end for the new line, and the end goes if nothing else leads to it.
	if (process.states[source.next]?.state_type === 'end') {
		const replaced = replaceState(process, sourceCode, { ...source, next: targetCode });
		return { ok: true, process: removeUnreachableStates(replaced, [source.next]) };
	}

	// Any other step now has two ways on, which is a decision after it.
	const routed = routeToTargets(process, [source.next, targetCode]);
	return {
		ok: true,
		process: replaceState(routed.process, sourceCode, { ...source, next: routed.entry })
	};
}

/**
 * Adds a new end state that nothing leads to yet, with the usual status. The result carries the name it was given.
 */
export function addEndState(process: WorkingProcess): { process: WorkingProcess; code: string } {
	return addState(process, newEndCode, { state_type: 'end', status: defaultEndStatus });
}

/**
 * Ends the journey at a step by pointing it at a new end state in place of wherever it went before. Whatever
 * the step used to continue to is left where it is, with one less line leading to it. A decision cannot be ended
 * as a whole, so it is given the end as a new way on instead.
 */
export function endJourneyAt(process: WorkingProcess, sourceCode: string): EditResult {
	const source = process.states[sourceCode];
	if (!source) return { ok: false, reason: 'There is no step to end the journey at.' };
	if (source.state_type === 'end') return { ok: false, reason: 'That is already an end.' };

	const added = addEndState(process);

	if (source.state_type === 'choice') {
		const drawn = drawLine(added.process, sourceCode, added.code);
		return drawn.ok ? { ...drawn, code: added.code } : drawn;
	}
	if (!hasNext(source)) return { ok: false, reason: 'That step cannot end the journey.' };
	const oldNext = source.next;
	if (oldNext !== undefined && process.states[oldNext]?.state_type === 'end') {
		return { ok: false, reason: 'The journey already ends there.' };
	}

	return {
		ok: true,
		process: replaceState(added.process, sourceCode, { ...source, next: added.code }),
		code: added.code
	};
}

// The kinds of step a person can add to a journey: an input, or a message, which is an output.
export type NewStepKind = 'input' | 'output';

// Builds a new step of each kind from its code, with placeholder wording and nothing after it. The record is keyed
// by every kind, so adding a kind without saying how its step is built fails to compile.
const newStepOfKind: Record<
	NewStepKind,
	(code: string) => Extract<WorkingState, { state_type: NewStepKind }>
> = {
	input: (code) => ({ state_type: 'input', ...placeholderInput(code) }),
	output: () => ({ state_type: 'output', ...placeholderOutput() })
};

/**
 * Tells whether some text names a kind of step that can be added. A palette hands over the kind as text, and
 * this says whether it is one that addLooseStep accepts.
 */
export function isNewStepKind(kind: string): kind is NewStepKind {
	return Object.hasOwn(newStepOfKind, kind);
}

/**
 * Adds a new step that is not joined to the journey yet. It has nothing after it, because the person decides
 * where it goes by drawing a line, and a step may be left that way while a journey is being built. The step is a
 * input or a message with a placeholder wording. The result carries the name of the new step.
 */
export function addLooseStep(
	process: WorkingProcess,
	kind: NewStepKind
): { process: WorkingProcess; code: string } {
	// The name is chosen first, because an input names the variable for its answer after it.
	const code = uniqueStateCode(process, newStepCode);
	return addState(process, code, newStepOfKind[kind](code));
}

/**
 * Adds a new step in front of the start of the process. It continues to the old start and becomes the new
 * start, which is what dragging a line out of the start dot onto empty canvas does. The result carries the name
 * of the new step.
 */
export function addStepBeforeStart(process: WorkingProcess, kind: NewStepKind): EditResult {
	const code = uniqueStateCode(process, newStepCode);
	// A process with no start yet has nothing for the new step to continue to, so it is left with nothing after it.
	const step = newStepOfKind[kind](code);
	const added = addState(
		process,
		code,
		process.start === undefined ? step : { ...step, next: process.start }
	);
	return { ok: true, process: setStart(added.process, added.code), code: added.code };
}

/**
 * Tells whether the journey can be ended at a state, so an editor only offers the action where it would do
 * something. A step can be ended when it continues to a state that is not already an end, or to nothing yet.
 */
export function canEndJourneyAt(process: WorkingProcess, code: string): boolean {
	const state = process.states[code];
	return (
		state !== undefined &&
		hasNext(state) &&
		(state.next === undefined || process.states[state.next]?.state_type !== 'end')
	);
}

/**
 * Gives a step several new ways on at once. A step is given a decision whose ways on are the route it
 * already had and the new targets, and a decision is given a new rule for each target it does not already
 * lead to. A step that only ended the journey gives up its end. The result carries the name of the decision
 * that has the new ways on.
 */
export function addBranch(
	process: WorkingProcess,
	sourceCode: string,
	targets: string[]
): EditResult {
	const source = process.states[sourceCode];
	if (!source || source.state_type === 'end')
		return { ok: false, reason: 'That step cannot branch.' };

	if (source.state_type === 'choice') {
		const existing = new Set(routesOf(source).map((route) => route.target));
		const added = targets.filter((target) => !existing.has(target));
		return {
			ok: true,
			process: replaceState(process, sourceCode, added.reduce(withWayOut, source)),
			code: sourceCode
		};
	}
	if (!hasNext(source)) return { ok: false, reason: 'That step cannot branch.' };

	// The route the step already had stays as a way on, unless it only ended the journey or it had none.
	const oldNext = source.next;
	const replacesEnd = oldNext !== undefined && process.states[oldNext]?.state_type === 'end';
	const keeps = oldNext === undefined || replacesEnd ? [] : [oldNext];
	const ways = [...new Set([...keeps, ...targets])];

	const routed = routeToTargets(process, ways);
	const changed = replaceState(routed.process, sourceCode, { ...source, next: routed.entry });
	return {
		ok: true,
		process: removeUnreachableStates(changed, replacesEnd ? [oldNext] : []),
		code: routed.entry
	};
}

/**
 * Puts a state that was changed in an edit form into the process. When the person chose that the state ends the
 * journey, the end is made in the same change, because a second change would start from a process that does not
 * have the edit yet. An end that only this state led to is taken out when the state stops leading to it, as it is
 * when a line is drawn from the state to somewhere else. Nothing else it used to lead to is taken out.
 */
export function applyStateEdit(
	process: WorkingProcess,
	code: string,
	updated: WorkingState,
	endsJourney: boolean
): WorkingProcess {
	const edited = replaceState(process, code, updated);
	const ended = endsJourney ? endJourneyAt(edited, code) : undefined;

	const before = process.states[code];
	const oldNext = before && hasNext(before) ? before.next : undefined;
	const leftEnd =
		oldNext !== undefined && process.states[oldNext]?.state_type === 'end' ? [oldNext] : [];
	return removeUnreachableStates(ended?.ok ? ended.process : edited, leftEnd);
}
