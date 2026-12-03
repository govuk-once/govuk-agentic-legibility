import type { RunEvent, RunStateDTO } from '$lib/types';
import { cleanTextPipes } from '$lib/server/agent/clean-text';
import { getOptionsFromState } from '$lib/server/agent/options-from-state';
import { isTerminalStatus } from '$lib/runs/status';
import { ExecutorError } from './types';

// Port of durable_poc/agent/api/events.py:watch_run. Neither executor pushes
// events, so this polls `getState` and turns the diffs into the `RunEvent`s
// sse.ts consumes: the transcript replays from the start on every connection,
// each new awaiting token is announced once, and the stream closes when the
// run reaches a terminal status with nothing awaiting.

export const POLL_INTERVAL_MS = 500;
const MAX_BACKOFF_MS = 5000;

export interface WatchOptions {
  pollIntervalMs?: number;
}

export function watchRunStream(
  runId: string,
  getState: (runId: string) => Promise<RunStateDTO>,
  signal: AbortSignal,
  { pollIntervalMs = POLL_INTERVAL_MS }: WatchOptions = {}
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let lastSeenIndex = 0;
  let failures = 0;
  const handledTokens = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  return new ReadableStream({
    start(controller) {
      const send = (event: RunEvent) => {
        if (!closed) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        if (timer) clearTimeout(timer);
        try {
          controller.close();
        } catch {
          // already closed by the client disconnecting
        }
      };
      signal.addEventListener('abort', close);

      const schedule = (ms: number) => {
        if (!closed) timer = setTimeout(poll, ms);
      };

      const poll = async () => {
        if (closed || signal.aborted) return;
        let state: RunStateDTO;
        try {
          state = await getState(runId);
          failures = 0;
        } catch (error) {
          // Like durable_poc's stream, keep polling an unknown id (a run that's
          // just been started may not be queryable yet) and ride out transient
          // engine errors with backoff instead of tearing the stream down.
          if (!(error instanceof ExecutorError && error.status === 404)) {
            console.warn(`[executor] polling ${runId} failed:`, error instanceof Error ? error.message : error);
          }
          failures += 1;
          schedule(Math.min(pollIntervalMs * 2 ** failures, MAX_BACKOFF_MS));
          return;
        }
        if (closed) return;

        const { transcript, awaiting } = state;
        for (let idx = lastSeenIndex; idx < transcript.length; idx++) {
          const cleanMsg = cleanTextPipes(transcript[idx].message ?? '');
          if (cleanMsg.startsWith('[ENGINE LOG]')) {
            send({ type: 'trace', category: 'ENGINE', summary: 'FSM Execution Event', detail: cleanMsg.replace('[ENGINE LOG]', '').trim() });
          } else {
            send({ type: 'message', role: 'assistant', text: cleanMsg });
            send({ type: 'trace', category: 'ENGINE', summary: 'OutputState Transcript Emitted', detail: cleanMsg });
          }
        }
        lastSeenIndex = Math.max(lastSeenIndex, transcript.length);

        const token = awaiting?.token;
        if (awaiting && token && !handledTokens.has(token)) {
          handledTokens.add(token);
          const cleanPrompt = cleanTextPipes(awaiting.prompt ?? '');
          if (cleanPrompt) {
            send({ type: 'message', role: 'assistant', text: cleanPrompt });
            send({
              type: 'trace',
              category: 'ENGINE',
              summary: `Awaiting InputState [${token}]`,
              detail: { prompt: cleanPrompt, schema: awaiting.schema }
            });
          }
          const opts = getOptionsFromState(state);
          send({ type: 'options', kind: opts.kind, options: opts.options });
          if (awaiting.timeout_seconds !== null && awaiting.timeout_seconds !== undefined) {
            send({ type: 'timeout', seconds: awaiting.timeout_seconds });
          }
        }

        if (!awaiting && isTerminalStatus(state.status)) {
          send({ type: 'completed', status: state.status });
          close();
          return;
        }
        schedule(pollIntervalMs);
      };
      void poll();
    },
    cancel() {
      closed = true;
      if (timer) clearTimeout(timer);
    }
  });
}

export function sseResponse(stream: ReadableStream<Uint8Array>): Response {
  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive'
    }
  });
}
