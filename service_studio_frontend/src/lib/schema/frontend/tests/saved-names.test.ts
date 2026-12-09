import { describe, expect, it } from 'vitest';
import { savedNames } from '$lib/schema/frontend/saved-names';
import type { WorkingProcess } from '$lib/schema/frontend/working-process';

const main = {
	process_id: 'main',
	vars: {},
	states: {
		run_work: { state_type: 'invoke', process: 'work', input: { nino: { $: 'nino' } } },
		run_baby: { state_type: 'invoke', process: 'baby' }
	}
} as unknown as WorkingProcess;

const work = { process_id: 'work', vars: {}, states: {} } as unknown as WorkingProcess;
const baby = { process_id: 'baby', vars: {}, states: {} } as unknown as WorkingProcess;
const processes = { main, work, baby };

describe('savedNames', () => {
	it('includes the values another process passes in', () => {
		expect([...savedNames(work, processes)]).toEqual(['input.nino']);
	});

	it.each([
		['the process that passes them', main],
		['a process that is passed nothing', baby]
	])('leaves the passed in values out of %s', (_, process) => {
		expect([...savedNames(process, processes)]).toEqual([]);
	});
});
