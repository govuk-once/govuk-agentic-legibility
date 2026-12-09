import { describe, expect, it } from 'vitest';
import {
	addDraftLine,
	noDrafts,
	promoteDrafts,
	type DraftKind,
	type DraftSet,
	type Endpoint
} from '$lib/process-graph/drafts';
import type { WorkingProcess } from '$lib/schema/frontend/working-process';

// The name step leads nowhere yet, and the last step already ends the journey.
const process = {
	start: 'name',
	states: {
		name: { state_type: 'input' },
		age: { state_type: 'input' },
		last: { state_type: 'input', next: 'end' },
		end: { state_type: 'end', status: 'succeeded' }
	}
} as unknown as WorkingProcess;

const state = (code: string): Endpoint => ({ kind: 'state', code });
const draft = (id: string): Endpoint => ({ kind: 'draft', id });

// Places a draft of each given kind, named by its id, and draws the given lines in order.
function canvas(drafts: Record<string, DraftKind>, ...lines: [Endpoint, Endpoint][]): DraftSet {
	const placed = Object.entries(drafts).map(([id, kind]) => ({
		id,
		kind,
		position: { x: 0, y: 0 }
	}));
	return lines.reduce<DraftSet>((set, [source, target]) => addDraftLine(set, source, target), {
		...noDrafts,
		drafts: placed
	});
}

describe('promoteDrafts', () => {
	it('makes the step a draft start leads to the start', () => {
		const set = canvas({ start: 'start' }, [draft('start'), state('age')]);

		const promoted = promoteDrafts(process, set);

		expect(promoted.process.start).toBe('age');
		expect(promoted.set).toEqual(noDrafts);
		expect(promoted.becameStates).toEqual({});
	});

	it('ends the journey at the step that leads to a draft end', () => {
		const set = canvas({ end: 'end' }, [state('name'), draft('end')]);

		const promoted = promoteDrafts(process, set);

		expect(promoted.process.states.name).toMatchObject({ next: promoted.becameStates.end });
		expect(promoted.set).toEqual(noDrafts);
	});

	it.each<[string, DraftSet]>([
		['a start that leads nowhere', canvas({ start: 'start' })],
		['an end nothing leads to', canvas({ end: 'end' })],
		['a decision nothing leads to', canvas({ decision: 'condition' })],
		[
			'a decision with one way on',
			canvas(
				{ decision: 'condition' },
				[state('name'), draft('decision')],
				[draft('decision'), state('age')]
			)
		]
	])('leaves %s on the canvas', (_, set) => {
		const promoted = promoteDrafts(process, set);

		expect(promoted.process).toBe(process);
		expect(promoted.set).toEqual(set);
	});

	it('makes a decision and the draft end it leads to in one change', () => {
		const set = canvas(
			{ decision: 'condition', end: 'end' },
			[state('name'), draft('decision')],
			[draft('decision'), state('age')],
			[draft('decision'), draft('end')]
		);

		const promoted = promoteDrafts(process, set);

		const { decision, end } = promoted.becameStates;
		expect(promoted.process.states[decision]).toMatchObject({
			rules: [{ next: 'age' }],
			default: end
		});
		expect(promoted.selectCode).toBe(decision);
		expect(promoted.set).toEqual(noDrafts);
	});

	it('keeps a refused draft, drops its lines and gives the reason once', () => {
		const set = canvas({ end: 'end' }, [state('last'), draft('end')]);

		const promoted = promoteDrafts(process, set);

		expect(promoted.process).toBe(process);
		expect(promoted.set).toEqual({ drafts: set.drafts, lines: [] });
		expect(promoted.reasons).toHaveLength(1);
	});

	it('goes on to other drafts after one is refused', () => {
		const set = canvas(
			{ waiting: 'end', refused: 'end', ready: 'end' },
			[state('last'), draft('refused')],
			[state('name'), draft('ready')]
		);

		const promoted = promoteDrafts(process, set);

		expect(Object.keys(promoted.becameStates)).toEqual(['ready']);
		expect(promoted.set.drafts.map((each) => each.id)).toEqual(['waiting', 'refused']);
	});
});
