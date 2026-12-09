import { expect, it } from 'vitest';
import { workflowFiles } from '$lib/publishing/publish-workflow';
import type { Workflow } from '$lib/schema/workflow/workflow';

it('keeps the manifest and each process in a file of its own', () => {
	const manifest = { id: 'dwp.example' };
	const main = { process_id: 'main' };
	const section = { process_id: 'section' };
	const files = workflowFiles({ manifest, processes: { main, section } } as unknown as Workflow);

	const contents = Object.entries(files).map(([name, text]) => [name, JSON.parse(text)]);
	expect(Object.fromEntries(contents)).toEqual({
		'workflow_manifest.json': manifest,
		'main.json': main,
		'section.json': section
	});
});
