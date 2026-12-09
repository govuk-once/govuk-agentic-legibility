<script lang="ts">
  import { DurableApiError, selectWorkflowForGoal } from '$lib/api/client';
  import type { WorkflowSearchResult } from '$lib/types';

  // Goal-driven workflow choice for the autonomous frontends: the user says
  // what they want to do, and the agent searches the workflow search server's
  // MCP tool and picks a workflow (/api/agentic/select-workflow). The agent's
  // reason and the other candidates are shown so the user can overrule it.
  // `choose()` is exported so a page can run it on Start if nobody pressed
  // "Find workflow" first.

  let {
    goal = $bindable(''),
    selected = $bindable(null),
    facts = ''
  }: {
    goal?: string;
    selected?: WorkflowSearchResult | null;
    facts?: string;
  } = $props();

  let choosing = $state(false);
  let reason = $state('');
  let candidates: WorkflowSearchResult[] = $state([]);
  let error: string | null = $state(null);
  let chosenFor = $state('');

  const keyOf = (r: WorkflowSearchResult) => r.workflow_id || r.id;
  const stale = $derived(!!selected && chosenFor !== goal.trim());

  export async function choose(): Promise<WorkflowSearchResult | null> {
    const g = goal.trim();
    if (!g) return null;
    choosing = true;
    error = null;
    try {
      const result = await selectWorkflowForGoal(g, facts);
      selected = result.workflow;
      reason = result.reason;
      candidates = result.candidates;
      chosenFor = g;
      return result.workflow;
    } catch (e) {
      error = e instanceof DurableApiError ? e.message : 'The agent could not choose a workflow';
      return null;
    } finally {
      choosing = false;
    }
  }

  function pick(candidate: WorkflowSearchResult) {
    selected = candidate;
    reason = 'Chosen by you.';
  }
</script>

<div class="govuk-form-group govuk-!-margin-bottom-4">
  <label class="govuk-label govuk-label--s" for="agent-goal">What do you want to do?</label>
  <div id="agent-goal-hint" class="govuk-hint govuk-!-font-size-16">
    The agent searches for the right service and starts it, for example "change the address on my driving licence".
  </div>
  <div class="agent-chooser__row">
    <input
      class="govuk-input"
      id="agent-goal"
      type="text"
      autocomplete="off"
      aria-describedby="agent-goal-hint"
      bind:value={goal}
      onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), choose())}
    />
    <button
      type="button"
      class="govuk-button govuk-button--secondary govuk-!-margin-bottom-0"
      disabled={!goal.trim() || choosing}
      onclick={choose}
    >
      {choosing ? 'Searching…' : 'Find workflow'}
    </button>
  </div>
</div>

{#if error}
  <p class="govuk-error-message">{error}</p>
{/if}

{#if chosenFor}
  <div class="govuk-inset-text govuk-!-margin-top-0">
    {#if selected}
      <p class="govuk-body govuk-!-margin-bottom-1">
        <strong>{selected.name ?? selected.id}</strong>
        {#if stale}<span class="govuk-tag govuk-tag--yellow govuk-!-margin-left-1">Goal changed</span>{/if}
      </p>
      {#if selected.description}<p class="govuk-body-s govuk-!-margin-bottom-1">{selected.description}</p>{/if}
    {:else}
      <p class="govuk-body govuk-!-margin-bottom-1"><strong>No clear match</strong></p>
    {/if}
    {#if reason}<p class="govuk-body-s ss-muted govuk-!-margin-bottom-0">{reason}</p>{/if}
  </div>

  {#if candidates.some((c) => keyOf(c) !== (selected && keyOf(selected)))}
    <details class="govuk-details govuk-!-margin-bottom-4">
      <summary class="govuk-details__summary">
        <span class="govuk-details__summary-text">{selected ? 'Other matches' : 'Possible matches'}</span>
      </summary>
      <div class="govuk-details__text">
        {#each candidates.filter((c) => keyOf(c) !== (selected && keyOf(selected))) as candidate (keyOf(candidate))}
          <div class="agent-chooser__candidate">
            <div>
              <span class="govuk-body-s govuk-!-font-weight-bold">{candidate.name ?? candidate.id}</span>
              {#if candidate.description}<p class="govuk-body-s govuk-!-margin-bottom-0">{candidate.description}</p>{/if}
            </div>
            <button type="button" class="govuk-button govuk-button--secondary govuk-!-margin-bottom-0" onclick={() => pick(candidate)}>
              Use this
            </button>
          </div>
        {/each}
      </div>
    </details>
  {/if}
{/if}

<style>
  .agent-chooser__row {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }

  .agent-chooser__candidate {
    display: flex;
    gap: 15px;
    align-items: center;
    justify-content: space-between;
    padding: 10px 0;
    border-bottom: 1px solid #b1b4b6;
  }
</style>
