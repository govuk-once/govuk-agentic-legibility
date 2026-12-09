<script lang="ts">
  import { DurableApiError, searchWorkflows } from '$lib/api/client';
  import type { WorkflowSearchResult } from '$lib/types';

  // Manual workflow search for the non-agent frontends: a search box over the
  // workflow search server (via /api/engine/workflows/search), debounced, with
  // each result's description so people can tell `govuk.forms.*` slugs apart.
  // The parent decides what picking a result does.

  let {
    onselect,
    busyId = null,
    actionLabel = 'Start',
    busyLabel = 'Starting…',
    limit = 10
  }: {
    onselect: (result: WorkflowSearchResult) => void;
    busyId?: string | null;
    actionLabel?: string;
    busyLabel?: string;
    limit?: number;
  } = $props();

  const DEBOUNCE_MS = 250;
  const inputId = `workflow-search-${Math.random().toString(36).slice(2, 8)}`;

  let query = $state('');
  let results: WorkflowSearchResult[] = $state([]);
  let error: string | null = $state(null);
  let loading = $state(false);
  let latest = 0;

  $effect(() => {
    const q = query.trim();
    const ticket = ++latest;
    loading = true;
    const timer = setTimeout(async () => {
      try {
        const found = await searchWorkflows(q, limit);
        if (ticket !== latest) return;
        results = found;
        error = null;
      } catch (e) {
        if (ticket !== latest) return;
        error = e instanceof DurableApiError ? e.message : 'Workflow search failed';
        results = [];
      } finally {
        if (ticket === latest) loading = false;
      }
    }, q ? DEBOUNCE_MS : 0);
    return () => clearTimeout(timer);
  });

  // The workflow_id the executor starts; falls back to the slug.
  const keyOf = (r: WorkflowSearchResult) => r.workflow_id || r.id;
</script>

<div class="govuk-form-group">
  <label class="govuk-label govuk-label--s" for={inputId}>What do you want to do?</label>
  <div class="govuk-hint">For example, "replace a lost MOT certificate" or "change my address".</div>
  <input class="govuk-input" id={inputId} type="search" autocomplete="off" bind:value={query} />
</div>

{#if error}
  <p class="govuk-error-message">{error}</p>
{/if}

<div class="workflow-search__results" aria-live="polite" aria-busy={loading}>
  {#each results as result (keyOf(result))}
    <div class="ss-card workflow-search__result">
      <div class="workflow-search__text">
        <span class="govuk-body govuk-!-font-weight-bold govuk-!-margin-0">{result.name ?? result.id}</span>
        {#if result.description && result.description !== result.name}
          <p class="govuk-body-s govuk-!-margin-0 ss-muted">{result.description}</p>
        {/if}
      </div>
      <button
        class="govuk-button ss-cta workflow-search__action govuk-!-margin-bottom-0"
        type="button"
        disabled={busyId === keyOf(result)}
        onclick={() => onselect(result)}
      >
        {busyId === keyOf(result) ? busyLabel : actionLabel}
      </button>
    </div>
  {:else}
    {#if !loading && !error}
      <p class="govuk-body ss-muted">{query.trim() ? 'No matching workflows.' : 'No workflows available.'}</p>
    {/if}
  {/each}
</div>

<style>
  .workflow-search__results :global(.ss-card:first-child) {
    border-top: 1px solid #b1b4b6;
  }

  .workflow-search__result {
    gap: 15px;
  }

  .workflow-search__text {
    flex: 1;
    min-width: 0;
  }

  .workflow-search__action {
    margin-left: auto;
    flex-shrink: 0;
  }
</style>
