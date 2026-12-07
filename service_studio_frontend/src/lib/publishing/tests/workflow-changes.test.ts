import { describe, expect, it } from 'vitest';
import { workflowChanges } from '$lib/publishing/workflow-changes';
import { placeholderApiCallDefaults } from '$lib/schema/frontend/placeholders';
import type { Workflow } from '$lib/schema/workflow/workflow';

const ask = { state_type: 'output', name: 'Ask' };
const done = { state_type: 'end', name: 'Done' };

function workflowOf(main: object, section: object, defaults = {}): Workflow {
	return {
		manifest: { entry: 'main', defaults },
		processes: { main: { states: main }, section: { states: section } }
	} as unknown as Workflow;
}

describe('workflowChanges', () => {
	it('counts the changes in every process', () => {
		const original = workflowOf({ ask, done }, { ask, done, old: ask });
		const edited = workflowOf({ ask, done, extra: ask }, { ask: { ...ask, name: 'New' }, done });

		expect(workflowChanges(edited, original)).toMatchObject({
			added: 1,
			changed: 1,
			removed: 1,
			unchanged: 3
		});
	});

	it('counts every state as added when there is no original', () => {
		expect(workflowChanges(workflowOf({ ask }, { ask }), undefined).added).toBe(2);
	});

	it.each([
		[
			'does not count filling in the API call defaults as a change',
			placeholderApiCallDefaults,
			false
		],
		['counts different API call defaults as a change', { retry: { max_attempts: 5 } }, true]
	])('%s', (_, apiCall, changed) => {
		const original = workflowOf({ ask }, {});
		const sent = workflowOf({ ask }, {}, { api_call: apiCall });

		expect(workflowChanges(sent, original).settingsChanged).toBe(changed);
	});
});
