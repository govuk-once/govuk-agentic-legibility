<script lang="ts">
  import { goto } from '$app/navigation';
  import { DurableApiError, startRun } from '$lib/api/client';
  import WorkflowSearch from '$lib/components/WorkflowSearch.svelte';
  import type { WorkflowSearchResult } from '$lib/types';

  let startError: string | null = $state(null);
  let startingId: string | null = $state(null);

  async function start(result: WorkflowSearchResult) {
    const workflowId = result.workflow_id || result.id;
    startError = null;
    startingId = workflowId;
    try {
      const { workflow_id } = await startRun(workflowId);
      await goto(`/web/${encodeURIComponent(workflow_id)}`);
    } catch (error) {
      startError = error instanceof DurableApiError ? error.message : 'Failed to start run';
    } finally {
      startingId = null;
    }
  }
</script>

<h1 class="govuk-heading-l">Start a workflow</h1>

{#if startError}
  <p class="govuk-error-message">{startError}</p>
{/if}

<WorkflowSearch onselect={start} busyId={startingId} />
