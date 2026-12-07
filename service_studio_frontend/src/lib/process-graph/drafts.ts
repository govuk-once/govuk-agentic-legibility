import {
	addBranch,
	addEndState,
	drawLine,
	endJourneyAt,
	type EditResult
} from '$lib/schema/frontend/edit-journey';
import { setStart } from '$lib/schema/frontend/edit-process';
import type { WorkingProcess } from '$lib/schema/frontend/working-process';

/*
	Shapes placed on the canvas that are not part of the process yet. A start needs a state to lead to, an end
	needs a state leading to it, and a decision needs a state leading in and ways on, so none of them can be
	written to the process on their own. They stay on the canvas as drafts, with the lines drawn to them, until
	enough is joined up. Then the change is made to the process and the draft is replaced by the real thing.
	A step is not a draft. It is added to the process as soon as it is dropped, because a step with nothing after
	it is allowed while a journey is being built.

	1. A draft start is promoted once a line leads from it to a state, which becomes the start of the process.
	2. A draft end is promoted once a line leads to it from a state, which then ends the journey there.
	3. A draft decision is promoted once a state leads to it and it leads to two or more states, which become
	   ways on from that state. A draft end that the decision leads to counts as one of them, and is made into an
	   end state in the same change, because otherwise each would wait for the other to be promoted first.*/

export type DraftKind = 'condition' | 'start' | 'end';

// One shape placed on the canvas that is not yet in the process. The id is made up for the canvas only.
export type Draft = { id: string; kind: DraftKind; position: { x: number; y: number } };

// One end of a line: the start dot, a state of the process, or a draft.
export type Endpoint =
	{ kind: 'start' } | { kind: 'state'; code: string } | { kind: 'draft'; id: string };

// A line drawn to or from a draft. A line between two real ends is made to the process at once and never kept.
export type DraftLine = { id: string; source: Endpoint; target: Endpoint };

export type DraftSet = { drafts: Draft[]; lines: DraftLine[] };

export const noDrafts: DraftSet = { drafts: [], lines: [] };

// Where a draft is in the result of promoting: the process, what is left, the new state to show, the state each
// promoted draft became, by the id of the draft, so it can be drawn where the draft was, and any reasons.
export type Promotion = {
	process: WorkingProcess;
	set: DraftSet;
	selectCode?: string;
	becameStates: Record<string, string>;
	reasons: string[];
};

/**
 * Makes a name for a draft. It is only used on the canvas, so it needs to be unique and nothing more.
 */
export function newDraftId(): string {
	return `draft-${crypto.randomUUID()}`;
}

/**
 * Tells whether two ends of a line are the same thing.
 */
function sameEndpoint(a: Endpoint, b: Endpoint): boolean {
	if (a.kind !== b.kind) return false;
	if (a.kind === 'state' && b.kind === 'state') return a.code === b.code;
	if (a.kind === 'draft' && b.kind === 'draft') return a.id === b.id;
	return true;
}

/**
 * Returns a copy of the set with a draft added.
 */
export function addDraft(set: DraftSet, draft: Draft): DraftSet {
	return { ...set, drafts: [...set.drafts, draft] };
}

/**
 * Returns a copy of the set with a line drawn between two ends, at least one of which is a draft. A line
 * that is already there is not added twice.
 */
export function addDraftLine(set: DraftSet, source: Endpoint, target: Endpoint): DraftSet {
	if (
		set.lines.some((line) => sameEndpoint(line.source, source) && sameEndpoint(line.target, target))
	)
		return set;
	return { ...set, lines: [...set.lines, { id: `${newDraftId()}-line`, source, target }] };
}

/**
 * Returns a copy of the set without some drafts and some lines. A line that touches a draft that goes is
 * taken out with it.
 */
export function removeFromDrafts(set: DraftSet, draftIds: string[], lineIds: string[]): DraftSet {
	const gone = new Set(draftIds);
	const touchesGone = (end: Endpoint) => end.kind === 'draft' && gone.has(end.id);

	return {
		drafts: set.drafts.filter((draft) => !gone.has(draft.id)),
		lines: set.lines.filter(
			(line) => !lineIds.includes(line.id) && !touchesGone(line.source) && !touchesGone(line.target)
		)
	};
}

/**
 * Tells whether a line may be drawn from one end to another. Lines between two states are asked of the
 * process itself, so a line that would not be accepted never snaps onto a shape. A line to or from a draft
 * only has to make sense for the shape: nothing leaves an end, nothing arrives at a start, and the start dot
 * only leads to a step.
 */
export function canDraw(
	process: WorkingProcess,
	set: DraftSet,
	source: Endpoint,
	target: Endpoint
): boolean {
	if (sameEndpoint(source, target) || target.kind === 'start') return false;

	const kindOf = (end: Endpoint) =>
		end.kind === 'draft' ? set.drafts.find((draft) => draft.id === end.id)?.kind : undefined;
	if (kindOf(source) === 'end' || kindOf(target) === 'start') return false;
	// A line from the start dot only means something when it leads to a state.
	if (source.kind === 'start' && target.kind === 'draft') return false;

	if (source.kind === 'state' && target.kind === 'state')
		return drawLine(process, source.code, target.code).ok;
	if (source.kind === 'start' && target.kind === 'state') return process.start !== target.code;

	// A line between a state and a draft waits on the canvas, so only a repeat is refused.
	return !set.lines.some(
		(line) => sameEndpoint(line.source, source) && sameEndpoint(line.target, target)
	);
}

/**
 * Draws a line between two ends that are both in the process. From the start dot it moves the start of the
 * process, and between two states it is drawn the same way as any other line.
 */
export function drawRealLine(
	process: WorkingProcess,
	source: Endpoint,
	target: Endpoint
): EditResult {
	if (target.kind !== 'state') return { ok: false, reason: 'A line must join two steps.' };
	if (source.kind === 'start') return { ok: true, process: setStart(process, target.code) };
	if (source.kind === 'state') return drawLine(process, source.code, target.code);
	return { ok: false, reason: 'A line must join two steps.' };
}

// The change made by promoting one draft, and the state each draft end became in the same change, by the id of the
// draft, so they can be taken off the canvas with the decision that leads to them.
type DraftPromotion = { result: EditResult; endStates: Record<string, string> };

// Tells whether an end of a line is the draft with the given id.
function isDraft(end: Endpoint, id: string): boolean {
	return end.kind === 'draft' && end.id === id;
}

// The code of the first state among the ends of some lines, in the order drawn.
function firstState(ends: Endpoint[]): string | undefined {
	return ends.find((end) => end.kind === 'state')?.code;
}

/**
 * Promotes a draft decision together with the draft ends it leads to. Each end is added to the process first, so
 * the decision can lead to it, and the ways on keep the order the lines were drawn in.
 */
function promoteDecision(
	process: WorkingProcess,
	set: DraftSet,
	source: string,
	outgoing: DraftLine[]
): DraftPromotion | undefined {
	const isDraftEnd = (end: Endpoint) =>
		end.kind === 'draft' && set.drafts.some((draft) => draft.id === end.id && draft.kind === 'end');
	const ways = outgoing
		.map((line) => line.target)
		.filter((end) => end.kind === 'state' || isDraftEnd(end));

	// The same state or end drawn to twice is one way on.
	const unique = ways.filter(
		(end, index) => ways.findIndex((other) => sameEndpoint(other, end)) === index
	);
	if (unique.length < 2) return undefined;

	let current = process;
	const endStates: Record<string, string> = {};
	const targets = unique.map((end) => {
		if (end.kind === 'state') return end.code;
		const added = addEndState(current);
		current = added.process;
		if (end.kind === 'draft') endStates[end.id] = added.code;
		return added.code;
	});

	return { result: addBranch(current, source, targets), endStates };
}

/**
 * Makes one draft part of the process, or gives nothing back when it does not have enough joined to it yet.
 */
function promoteDraft(
	process: WorkingProcess,
	set: DraftSet,
	draft: Draft
): DraftPromotion | undefined {
	const outgoing = set.lines.filter((line) => isDraft(line.source, draft.id));
	const incoming = set.lines.filter((line) => isDraft(line.target, draft.id));
	const target = firstState(outgoing.map((line) => line.target));
	const source = firstState(incoming.map((line) => line.source));

	if (draft.kind === 'start') {
		if (target === undefined) return undefined;
		return { result: { ok: true, process: setStart(process, target) }, endStates: {} };
	}
	if (source === undefined) return undefined;
	if (draft.kind === 'end') return { result: endJourneyAt(process, source), endStates: {} };
	return promoteDecision(process, set, source, outgoing);
}

/**
 * Makes every draft that has enough joined to it part of the process, and replaces each with the real
 * thing. A draft that cannot be promoted because the process refuses the change keeps its place, loses the lines
 * that were refused, and the reason is returned.
 */
export function promoteDrafts(process: WorkingProcess, set: DraftSet): Promotion {
	let current = process;
	let remaining = set;
	let selectCode: string | undefined;
	const becameStates: Record<string, string> = {};
	const reasons: string[] = [];

	// A draft end that a decision made real has no lines left when its own turn comes, so it is not promoted twice.
	for (const draft of set.drafts) {
		const promoted = promoteDraft(current, remaining, draft);
		if (!promoted) continue;
		const { result, endStates } = promoted;

		if (!result.ok) {
			// The refused lines are dropped so the same reason is not given again. The draft stays for another try.
			reasons.push(result.reason);
			const refused = remaining.lines.filter(
				(line) => isDraft(line.source, draft.id) || isDraft(line.target, draft.id)
			);
			remaining = removeFromDrafts(
				remaining,
				[],
				refused.map((line) => line.id)
			);
			continue;
		}

		current = result.process;
		// A start leads to a state that is already drawn. An end or a decision is a new state, drawn where its draft was.
		if (draft.kind !== 'start' && result.code) becameStates[draft.id] = result.code;
		Object.assign(becameStates, endStates);
		// A decision that has just been made is shown, so its ways on can be set straight away.
		if (draft.kind === 'condition') selectCode = result.code;

		// The draft is replaced by the real thing, so it goes with every line that touched it.
		remaining = removeFromDrafts(remaining, [draft.id, ...Object.keys(endStates)], []);
	}

	return { process: current, set: remaining, selectCode, becameStates, reasons };
}
