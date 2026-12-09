import { resolve } from '$app/paths';
import type { StageLinks } from '$lib/components/layout/progress-stages';

// Where each stage of the banner goes back to in the editor and the owner review. Both give the same addresses, and
// the banner only links the stages that are complete. Create has none, because going back to it would start a new
// draft and not return to this one.
export const stageLinks: StageLinks = {
	Start: resolve('/onboard'),
	Edit: resolve('/edit'),
	'Owner review': resolve('/owner-review')
};
