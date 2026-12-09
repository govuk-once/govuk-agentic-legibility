import { resolve } from '$app/paths';
import { goToChosenMethod } from '$lib/components/onboarding/draft-methods';
import type { PageLoad } from './$types';

// Drafting with the assistant asks for the details of the service. Starting from an existing service goes straight to
// the list of example services, so nothing is generated.
export const load: PageLoad = ({ url }) => {
	goToChosenMethod(url, {
		automation: resolve('/onboard/service/details'),
		existing: resolve('/onboard/service/examples')
	});
};
