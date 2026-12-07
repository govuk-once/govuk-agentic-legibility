import { openDraftForReview } from '$lib/form-editor/review-draft';
import type { PageLoad } from './$types';

// The owner review works on the draft open in this browser tab, which Send to review saved at the owner review stage.
export const load: PageLoad = () => openDraftForReview();
