import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDraft } from '$lib/drafts/draft-store';

// Puts one draft with the given positions in the browser's storage.
function storeDraft(positions: unknown) {
	const draft = {
		id: 'draft_1',
		name: 'A form',
		stage: 'Edit',
		steps: 1,
		savedAt: '2026-12-07T12:00:00.000Z',
		workflow: { manifest: { entry: 'main' }, processes: { main: {} } },
		positions
	};
	vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(draft) });
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('openDraft', () => {
	it.each([
		['keeps the positions of each process', { main: { step_1: { x: 1, y: 2 } } }, true],
		['drops positions saved before they were kept by process', { step_1: { x: 1, y: 2 } }, false]
	])('%s', async (_, positions, kept) => {
		storeDraft(positions);

		expect(await openDraft('draft_1')).toMatchObject({
			ok: true,
			draft: { positions: kept ? positions : {} }
		});
	});
});
