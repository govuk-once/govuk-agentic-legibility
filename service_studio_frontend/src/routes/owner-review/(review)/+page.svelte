<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Progress from '$lib/components/layout/Progress.svelte';
	import ReviewPageTitle from '$lib/components/review/ReviewPageTitle.svelte';
	import SaveDraftButton from '$lib/components/editor/SaveDraftButton.svelte';
	import { stagesAt } from '$lib/components/layout/progress-stages';
	import ErrorSummary from '$lib/components/review/ErrorSummary.svelte';
	import { deleteDraft } from '$lib/drafts/draft-store';
	import { flexConnections } from '$lib/editor/flex-connections';
	import { saveReviewedDraft } from '$lib/editor/review-draft';
	import { stageLinks } from '$lib/editor/stage-links';
	import { totalSteps } from '$lib/editor/step-counts';
	import { exampleWorkflow } from '$lib/examples/example-workflow';
	import { publishWorkflow } from '$lib/publishing/publish-workflow';
	import { workflowChanges } from '$lib/publishing/workflow-changes';
	import { asLiveVersion, publishVersion } from '$lib/publishing/workflow-version';
	import {
		agentNotesLimit,
		ownerDetailsOf,
		ownerDetailsProblems,
		withOwnerDetails,
		type OwnerDetails,
		type OwnerDetailsField,
		type OwnerDetailsProblem
	} from '$lib/schema/frontend/owner-details';
	import type { Workflow } from '$lib/schema/workflow/workflow';
	import type { PageProps, Snapshot } from './$types';

	let { data }: PageProps = $props();

	const stages = stagesAt('Owner review', stageLinks);

	// The example the draft was started from stands in for its live version. What changed and the version it is
	// published as are both worked out against it.
	const original = $derived(exampleWorkflow(data.draft.startedFrom));
	const changes = $derived(workflowChanges(data.workflow, original));
	// The workflow settings count as one change, so a draft with only its settings changed never says it has none.
	const changeCount = $derived(
		changes.added + changes.changed + changes.removed + (changes.settingsChanged ? 1 : 0)
	);
	const stateCount = $derived(changes.added + changes.changed + changes.unchanged);
	const version = $derived(publishVersion(data.workflow.manifest, original?.manifest));

	const connections = $derived(flexConnections(data.workflow.processes));
	const allConnected = $derived(connections.connected === connections.total);
	const steps = $derived(totalSteps(data.workflow.processes));

	// The owner details as they are typed. They start from what the draft already holds, and are only written into it
	// when Save draft or Sign off and publish finds no problem with them. The page never loads the draft again while it
	// is open, so only the starting value is read.
	let details = $state(untrack(() => ownerDetailsOf(data.workflow.manifest)));

	// Keeps what has been typed when the person leaves the page, such as to view the API calls, so it is still there when
	// they come back with the browser's back button. A different draft may have been opened since, so the draft's id is
	// kept too and one draft's owner is never filled in on another draft.
	export const snapshot: Snapshot<{ draftId: string; typed: OwnerDetails }> = {
		capture: () => ({ draftId: data.draft.id, typed: $state.snapshot(details) }),
		restore: ({ draftId, typed }) => {
			if (draftId === data.draft.id) details = typed;
		}
	};

	// The problems found when the person last saved or signed off. They are only shown after that, so an empty field is
	// not marked as wrong before anything has been typed.
	let problems = $state<OwnerDetailsProblem[]>([]);
	const problemFor = (field: OwnerDetailsField) =>
		problems.find((problem) => problem.field === field)?.message;
	const notesProblem = $derived(problemFor('agentNotes'));

	// The agent context is optional, so the owner details count as added once the owner's own fields pass their check.
	const ownerAdded = $derived(
		ownerDetailsProblems(details).every((problem) => problem.field === 'agentNotes')
	);

	// The id of each field, so the error summary can link to it.
	const fieldIds: Record<OwnerDetailsField, string> = {
		firstName: 'owner-first-name',
		lastName: 'owner-last-name',
		department: 'owner-department',
		serviceName: 'service-name',
		email: 'owner-email',
		agentNotes: 'agent-notes'
	};

	// The developer view of the editor, where the API calls are connected.
	const developerViewHref = `${resolve('/edit')}?view=developer`;

	/**
	 * Checks the owner details and gives the workflow with them written in. When any field has a problem it gives nothing,
	 * and the problems are listed at the top of the page.
	 */
	function workflowWithDetails(): Workflow | undefined {
		problems = ownerDetailsProblems(details);
		if (problems.length > 0) return undefined;
		return { ...data.workflow, manifest: withOwnerDetails(data.workflow.manifest, details) };
	}

	// Saves the owner details into the draft so the owner can come back to the review later.
	async function saveOwnerReview(): Promise<boolean> {
		const workflow = workflowWithDetails();
		if (!workflow) return false;
		await saveReviewedDraft(data.draft, workflow);
		return true;
	}

	// Why the last try at publishing failed, if it did.
	let publishError = $state<string | undefined>();

	/**
	 * Signs off and publishes the workflow with the owner details and its new version written in. The draft is only
	 * deleted once it is published, so it is not lost when publishing fails. What the next page shows about it is passed
	 * with the navigation to it, because the draft is gone by then.
	 */
	async function signOffAndPublish(event: SubmitEvent) {
		event.preventDefault();
		publishError = undefined;
		const workflow = workflowWithDetails();
		if (!workflow) return;

		const liveWorkflow = asLiveVersion(workflow, version.version);
		try {
			await publishWorkflow(liveWorkflow);
		} catch (error) {
			publishError = error instanceof Error ? error.message : 'This could not be published.';
			return;
		}

		const { description, version: publishedVersion } = liveWorkflow.manifest;
		await deleteDraft(data.draft.id);
		await goto(resolve('/owner-review/published'), {
			state: { published: { description, version: publishedVersion } }
		});
	}
</script>

<svelte:head>
	<title>{problems.length > 0 ? 'Error: ' : ''}Owner review | Service Studio</title>
</svelte:head>

{#snippet textField(
	field: OwnerDetailsField,
	label: string,
	type: 'text' | 'email',
	autocomplete: AutoFill
)}
	{@const problem = problemFor(field)}
	<div class="govuk-form-group govuk-!-margin-bottom-0" class:govuk-form-group--error={problem}>
		<label class="govuk-label govuk-label--s" for={fieldIds[field]}>{label}</label>
		{#if problem}
			<p id="{fieldIds[field]}-error" class="govuk-error-message">
				<span class="govuk-visually-hidden">Error:</span>
				{problem}
			</p>
		{/if}
		<input
			class="govuk-input"
			class:govuk-input--error={problem}
			id={fieldIds[field]}
			name={field}
			{type}
			{autocomplete}
			spellcheck="false"
			aria-describedby={problem ? `${fieldIds[field]}-error` : undefined}
			bind:value={details[field]}
		/>
	</div>
{/snippet}

<!-- A mark before each sign off item: green with a tick when it is done, and an empty grey ring until then. -->
{#snippet checkItem(done: boolean, label: string, detail: string)}
	<li class="owner-review__check">
		<span class="owner-review__mark" class:owner-review__mark--done={done} aria-hidden="true">
			{#if done}
				<svg width="12" height="12" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">
					<path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="#ffffff" stroke-width="2.4" />
				</svg>
			{/if}
		</span>
		<span>
			<span class="govuk-visually-hidden">{done ? 'Done:' : 'Not done:'}</span>
			<span class="govuk-body govuk-!-margin-bottom-0">{label}</span>
			{#if detail}
				<span
					class="govuk-body-s govuk-!-margin-bottom-0 secondary-text owner-review__check-detail"
				>
					{detail}
				</span>
			{/if}
		</span>
	</li>
{/snippet}

<Progress {stages} />

<main>
	<ReviewPageTitle
		heading="Owner review"
		intro="Check what changed, confirm who owns this journey and add any context for the agent. Then sign off."
	/>

	<div class="owner-review">
		<ErrorSummary
			problems={problems.map((problem) => ({
				fieldId: fieldIds[problem.field],
				message: problem.message
			}))}
		/>

		<div class="owner-review__columns">
			<section class="owner-review__column" aria-labelledby="summary">
				<h2 class="govuk-heading-m govuk-!-margin-bottom-4" id="summary">Summary</h2>
				<div class="owner-review__panel">
					{#if original}
						<h3 class="govuk-heading-s govuk-!-margin-bottom-1">
							{changeCount}
							{changeCount === 1 ? 'change' : 'changes'}
						</h3>
						<p class="govuk-body govuk-!-margin-bottom-1 secondary-text">
							{changes.unchanged} of {stateCount} states are unchanged
						</p>
					{:else}
						<h3 class="govuk-heading-s govuk-!-margin-bottom-1">New journey</h3>
						<p class="govuk-body govuk-!-margin-bottom-1 secondary-text">
							There is no live version to compare with, so every state is new.
						</p>
					{/if}
					{#if changes.settingsChanged}
						<p class="govuk-body govuk-!-margin-bottom-1 secondary-text">
							Workflow settings changed
						</p>
					{/if}
					<p class="govuk-body govuk-!-margin-bottom-4 secondary-text">
						Version {version.version}{version.replaces
							? `, replaces live version ${version.replaces}`
							: ''}
					</p>
					<ul class="owner-review__totals">
						<li class="owner-review__total owner-review__total--added">
							<span class="owner-review__total-icon" aria-hidden="true">
								<svg width="22" height="22" viewBox="0 0 24 24">
									<path d="M12 5V19M5 12H19" fill="none" stroke="#ffffff" stroke-width="3" />
								</svg>
							</span>
							<span
								class="govuk-body govuk-!-font-size-27 govuk-!-font-weight-bold govuk-!-margin-bottom-0"
							>
								{changes.added}
							</span>
							<span class="govuk-body-s govuk-!-margin-bottom-0">Added</span>
						</li>
						<li class="owner-review__total owner-review__total--changed">
							<span class="owner-review__total-icon" aria-hidden="true">
								<svg width="22" height="22" viewBox="0 0 24 24">
									<path d="M4 20L5 15L15.5 4.5L19.5 8.5L9 19Z" fill="#ffffff" />
								</svg>
							</span>
							<span
								class="govuk-body govuk-!-font-size-27 govuk-!-font-weight-bold govuk-!-margin-bottom-0"
							>
								{changes.changed}
							</span>
							<span class="govuk-body-s govuk-!-margin-bottom-0">Changed</span>
						</li>
						<li class="owner-review__total owner-review__total--removed">
							<span class="owner-review__total-icon" aria-hidden="true">
								<svg width="22" height="22" viewBox="0 0 24 24">
									<path d="M5 12H19" fill="none" stroke="#ffffff" stroke-width="3" />
								</svg>
							</span>
							<span
								class="govuk-body govuk-!-font-size-27 govuk-!-font-weight-bold govuk-!-margin-bottom-0"
							>
								{changes.removed}
							</span>
							<span class="govuk-body-s govuk-!-margin-bottom-0">Removed</span>
						</li>
					</ul>
				</div>

				<!-- The same blue panel as the agent context on a step's edit card. The notes are held in the page's state, so
					they are saved with the owner details although the panel sits outside the owner details form. -->
				<div
					class="owner-review__panel owner-review__panel--agent owner-review__fill govuk-!-margin-top-4"
				>
					<h3 class="govuk-heading-s govuk-!-margin-bottom-1">
						Agent context <span class="govuk-!-font-weight-regular">(optional)</span>
					</h3>
					<p class="govuk-body govuk-!-margin-bottom-4 secondary-text">
						Information the agent can use every time the journey is used.
					</p>
					<div
						class="govuk-form-group govuk-!-margin-bottom-0"
						class:govuk-form-group--error={notesProblem}
					>
						<label class="govuk-label govuk-label--s" for={fieldIds.agentNotes}>
							Notes for the agent
						</label>
						<div id="agent-notes-hint" class="govuk-hint">
							For example, anything the agent must never ask for
						</div>
						{#if notesProblem}
							<p id="agent-notes-error" class="govuk-error-message">
								<span class="govuk-visually-hidden">Error:</span>
								{notesProblem}
							</p>
						{/if}
						<textarea
							class="govuk-textarea govuk-!-margin-bottom-1"
							class:govuk-textarea--error={notesProblem}
							id={fieldIds.agentNotes}
							name="agentNotes"
							rows="4"
							aria-describedby="agent-notes-hint agent-notes-count{notesProblem
								? ' agent-notes-error'
								: ''}"
							bind:value={details.agentNotes}></textarea>
						<p
							id="agent-notes-count"
							class="govuk-body-s govuk-!-margin-bottom-0 secondary-text"
							aria-live="polite"
						>
							{details.agentNotes.length.toLocaleString('en-GB')} of {agentNotesLimit.toLocaleString(
								'en-GB'
							)} characters
						</p>
					</div>
				</div>
			</section>

			<section class="owner-review__column" aria-labelledby="owner-details">
				<h2 class="govuk-heading-m govuk-!-margin-bottom-4" id="owner-details">Owner details</h2>
				<form
					class="owner-review__owner-form owner-review__fill"
					id="owner-review"
					novalidate
					onsubmit={signOffAndPublish}
				>
					<div class="owner-review__panel owner-review__fill">
						<!-- Shows the name the journey is published with, so it follows a new service name as it is typed. -->
						<h3 class="govuk-heading-s govuk-!-margin-bottom-1">Journey</h3>
						<p class="govuk-body govuk-!-margin-bottom-4 secondary-text">
							{details.serviceName.trim() || data.workflow.manifest.description}
						</p>
						{@render textField('serviceName', 'Service name (optional)', 'text', 'off')}
						<hr class="govuk-section-break govuk-section-break--m govuk-section-break--visible" />
						<h3 class="govuk-heading-s govuk-!-margin-bottom-1">Owner</h3>
						<p class="govuk-body govuk-!-margin-bottom-4 secondary-text">
							Accountable for this journey once it is live.
						</p>
						<!-- The names sit two to a row, as they are short and full width fields would look as if they needed more.
							A department and an email address are often long, so each has a row of its own. -->
						<div class="owner-review__field-pairs">
							{@render textField('firstName', 'First name', 'text', 'given-name')}
							{@render textField('lastName', 'Last name', 'text', 'family-name')}
							<div class="owner-review__full-row">
								{@render textField('department', 'Department', 'text', 'organization')}
							</div>
							<div class="owner-review__full-row">
								{@render textField('email', 'Email', 'email', 'email')}
							</div>
						</div>
					</div>
				</form>

				<div
					class="owner-review__panel owner-review__panel--grey owner-review__technical govuk-!-margin-top-4"
				>
					<div>
						<h3 class="govuk-heading-s govuk-!-margin-bottom-1">
							{allConnected ? 'Technical review complete' : 'Technical review not complete'}
						</h3>
						<p class="govuk-body govuk-!-margin-bottom-0 secondary-text">
							{connections.total === 0
								? 'No API calls'
								: `${connections.connected} of ${connections.total} API calls connected`}
						</p>
					</div>
					<!-- The address is made with resolve and has the view added after it as a query. The lint rule only accepts
						an address with nothing after it, so it is turned off for this one link. -->
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
					<a class="govuk-link govuk-body" href={developerViewHref}>View details</a>
				</div>
			</section>

			<section class="owner-review__column" aria-labelledby="sign-off">
				<h2 class="govuk-heading-m govuk-!-margin-bottom-4" id="sign-off">Sign off</h2>
				<div class="owner-review__panel owner-review__sign-off owner-review__fill">
					<p class="govuk-body govuk-!-margin-bottom-1 secondary-text">Signing off as</p>
					<p class="govuk-body govuk-!-font-weight-bold govuk-!-margin-bottom-0">
						{ownerAdded
							? `${details.firstName.trim()} ${details.lastName.trim()}`
							: 'No owner added yet'}
					</p>
					<!-- The same rule as the one under the journey name in the owner card, so the two sit level. -->
					<hr class="govuk-section-break govuk-section-break--m govuk-section-break--visible" />

					<ul class="owner-review__checks">
						{@render checkItem(ownerAdded, 'Owner details added', '')}
						<!-- Send to review refuses a draft with errors and the review checks it against the schema again when
							it opens, so a draft that reaches this page has passed its checks. -->
						{@render checkItem(
							true,
							'Validation checks passed',
							`${steps} ${steps === 1 ? 'step' : 'steps'}, no errors`
						)}
						{@render checkItem(
							allConnected,
							'Developer steps complete',
							connections.total === 0
								? 'No API calls'
								: `${connections.connected} of ${connections.total} API calls connected to Flex`
						)}
					</ul>

					<div class="owner-review__actions">
						<button class="govuk-button govuk-!-margin-bottom-0" type="submit" form="owner-review">
							Sign off and publish
						</button>
						{#if publishError}
							<p
								class="govuk-error-message govuk-!-font-size-16 govuk-!-margin-bottom-0"
								role="alert"
							>
								{publishError} Try again.
							</p>
						{/if}
						<SaveDraftButton onSave={saveOwnerReview} />
						<p class="govuk-body-s govuk-!-margin-bottom-0 secondary-text">
							Nothing goes live until the owner signs off.
						</p>
					</div>
				</div>
			</section>
		</div>
	</div>
</main>

<style>
	/* Lines the page up with GOV.UK in the header, as the title above it is. */
	.owner-review {
		padding: 30px 40px 50px;
	}

	/* The columns follow the design: what changed and the owner details take the most room, and sign off is narrower. */
	.owner-review__columns {
		display: grid;
		grid-template-columns: minmax(0, 52fr) minmax(0, 47fr) minmax(0, 30fr);
		gap: 50px;
		align-items: start;
	}

	.owner-review__panel {
		padding: 20px;
		border: 1px solid #b1b4b6;
	}

	.owner-review__panel--grey {
		background-color: #f3f2f1;
	}

	/* The same colours as the agent context panel on a step's edit card, so the two read as the same thing. */
	.owner-review__panel--agent {
		background-color: #f3f7fb;
		border: 2px solid #1d70b8;
	}

	/* Each box starts as wide as its icon, number and word, and the space left in the row is shared between them, so
		a long word such as Removed is not squeezed while a short one such as Added has room to spare. A row too narrow
		for all three wraps the last box onto a new line rather than letting it spill out of the card. */
	.owner-review__totals {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.owner-review__total {
		display: flex;
		flex: 1 1 auto;
		align-items: center;
		gap: 7px;
		min-height: 64px;
		padding: 0 8px;
	}

	.owner-review__total-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 40px;
		height: 40px;
	}

	/* Each kind of change has its own colour: a tint behind the box and the full colour behind its icon. */
	.owner-review__total--added {
		background-color: #e8f1f8;
	}

	.owner-review__total--added .owner-review__total-icon {
		background-color: #1d70b8;
	}

	.owner-review__total--changed {
		background-color: #f0ecf7;
	}

	.owner-review__total--changed .owner-review__total-icon {
		background-color: #7f65b7;
	}

	.owner-review__total--removed {
		background-color: #eceded;
	}

	.owner-review__total--removed .owner-review__total-icon {
		background-color: #505a5f;
	}

	.owner-review__technical {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 15px;
	}

	.owner-review__field-pairs {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 15px;
	}

	.owner-review__full-row {
		grid-column: 1 / -1;
	}

	/* Each column stretches to the height of the tallest one, and one card in it grows to fill the space left, so the
		last card in every column ends on the same line. */
	.owner-review__column {
		display: flex;
		flex-direction: column;
		align-self: stretch;
	}

	.owner-review__fill {
		flex: 1 1 auto;
	}

	/* The form holds the owner card, so it passes the space on to the card. */
	.owner-review__owner-form {
		display: flex;
		flex-direction: column;
	}

	.owner-review__checks {
		display: flex;
		flex-direction: column;
		gap: 15px;
		margin: 0;
		padding: 0 0 20px;
		list-style: none;
	}

	.owner-review__check {
		display: flex;
		align-items: flex-start;
		gap: 10px;
	}

	.owner-review__check-detail {
		display: block;
	}

	.owner-review__mark {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		box-sizing: border-box;
		width: 22px;
		height: 22px;
		border: 2px solid #b1b4b6;
		border-radius: 50%;
	}

	.owner-review__mark--done {
		background-color: #00703c;
		border-color: #00703c;
	}

	.owner-review__sign-off {
		display: flex;
		flex-direction: column;
	}

	/* The buttons fill the width of the narrow sign off panel, one above the other. They are pushed to the bottom of
		the panel, with a rule above them, so the checks stay at the top and the buttons line up with the card bottoms
		beside them. */
	.owner-review__actions {
		display: flex;
		flex-direction: column;
		gap: 15px;
		margin-top: auto;
		padding-top: 20px;
		border-top: 1px solid #b1b4b6;
	}

	.owner-review__actions :global(.govuk-button) {
		width: 100%;
	}

	/* Below desktop width the columns are too narrow, so they stack in the order they are read. */
	@media (max-width: 1020px) {
		.owner-review__columns {
			grid-template-columns: minmax(0, 1fr);
			gap: 40px;
		}
	}

	@media (max-width: 640px) {
		.owner-review {
			padding: 20px 15px 30px;
		}

		.owner-review__field-pairs {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
