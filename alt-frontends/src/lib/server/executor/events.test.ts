import { describe, expect, it } from 'vitest';
import type { RunEvent, RunStateDTO } from '$lib/types';
import { watchRunStream } from './events';
import { ExecutorError } from './types';

async function collect(stream: ReadableStream<Uint8Array>, max = 50): Promise<RunEvent[]> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (let i = 0; i < max; i++) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  return text
    .split('\n\n')
    .filter((chunk) => chunk.startsWith('data: '))
    .map((chunk) => JSON.parse(chunk.slice(6)) as RunEvent);
}

function sequence(states: Array<RunStateDTO | Error>) {
  let i = 0;
  return async () => {
    const next = states[Math.min(i++, states.length - 1)];
    if (next instanceof Error) throw next;
    return next;
  };
}

const base: RunStateDTO = { workflow_id: 'r1', status: 'RUNNING', awaiting: null, transcript: [] };

describe('watchRunStream', () => {
  it('replays the transcript, announces each awaiting token once, and closes on completion', async () => {
    const awaiting = { token: 't1', prompt: 'Your name?', schema: { kind: 'text' }, timeout_seconds: 30 } as RunStateDTO['awaiting'];
    const getState = sequence([
      { ...base, transcript: [{ step: 1, timestamp: '', message: 'Welcome' }], awaiting },
      { ...base, transcript: [{ step: 1, timestamp: '', message: 'Welcome' }], awaiting },
      {
        ...base,
        status: 'COMPLETED',
        transcript: [
          { step: 1, timestamp: '', message: 'Welcome' },
          { step: 2, timestamp: '', message: '[ENGINE LOG] done' }
        ]
      }
    ]);

    const events = await collect(watchRunStream('r1', getState, new AbortController().signal, { pollIntervalMs: 1 }));

    expect(events.map((e) => e.type)).toEqual(['message', 'trace', 'message', 'trace', 'options', 'timeout', 'trace', 'completed']);
    expect(events[0]).toEqual({ type: 'message', role: 'assistant', text: 'Welcome' });
    expect(events[2]).toEqual({ type: 'message', role: 'assistant', text: 'Your name?' });
    expect(events[5]).toEqual({ type: 'timeout', seconds: 30 });
    expect(events[6]).toMatchObject({ type: 'trace', summary: 'FSM Execution Event', detail: 'done' });
    expect(events[7]).toEqual({ type: 'completed', status: 'COMPLETED' });
  });

  it('closes on any terminal status, not just COMPLETED', async () => {
    const events = await collect(
      watchRunStream('r1', sequence([{ ...base, status: 'TIMED_OUT' }]), new AbortController().signal, { pollIntervalMs: 1 })
    );
    expect(events).toEqual([{ type: 'completed', status: 'TIMED_OUT' }]);
  });

  it('keeps polling through 404s and transient errors', async () => {
    const getState = sequence([new ExecutorError(404, 'not yet'), new ExecutorError(503, 'temporal down'), { ...base, status: 'FAILED' }]);
    const events = await collect(watchRunStream('r1', getState, new AbortController().signal, { pollIntervalMs: 1 }));
    expect(events).toEqual([{ type: 'completed', status: 'FAILED' }]);
  });

  it('stops when the client disconnects', async () => {
    const controller = new AbortController();
    let polls = 0;
    const stream = watchRunStream(
      'r1',
      async () => {
        polls++;
        return base;
      },
      controller.signal,
      { pollIntervalMs: 1 }
    );
    const reading = collect(stream);
    await new Promise((resolve) => setTimeout(resolve, 20));
    controller.abort();
    expect(await reading).toEqual([]);
    const pollsAtAbort = polls;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(polls).toBe(pollsAtAbort);
  });
});
