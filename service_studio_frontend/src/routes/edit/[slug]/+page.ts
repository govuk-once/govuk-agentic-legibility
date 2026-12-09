import { error } from '@sveltejs/kit';
import { exampleWorkflow } from '$lib/examples/example-workflow';
import type { PageLoad } from './$types';

// The examples are bundled when the app is built, so finding one by its slug needs no server request. A slug that
// matches no example, or an example that failed validation, gives an error page, so the editor never tries to draw
// something it cannot open.
export const load: PageLoad = ({ params }) => {
	const workflow = exampleWorkflow(params.slug);
	if (!workflow) error(404, 'Example not found');

	return { slug: params.slug, workflow };
};
