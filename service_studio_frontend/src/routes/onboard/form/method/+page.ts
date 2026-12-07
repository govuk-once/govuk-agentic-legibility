import { resolve } from '$app/paths';
import { goToChosenMethod } from '$lib/components/onboarding/draft-methods';
import type { PageLoad } from './$types';

// Drafting with the assistant asks for the details of the form. Starting from an existing form goes straight to the
// list of example forms, so nothing is generated.
export const load: PageLoad = ({ url }) => {
	goToChosenMethod(url, {
		automation: resolve('/onboard/form/details'),
		existing: resolve('/onboard/form/examples')
	});
};
