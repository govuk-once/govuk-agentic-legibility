import { describe, expect, it } from 'vitest';
import { definitionIdFromRunId, numericWorkflowId, toActiveRun, toRunState } from './engine-mappers';

describe('toRunState', () => {
  it('maps an awaiting engine response onto RunStateDTO', () => {
    const state = toRunState({
      execution_id: 'sfsm-dvla.change_of_address-1a2b3c4d',
      status: 'Running',
      current_state: { process_id: 'main', state_id: 'ask_postcode' },
      awaiting: {
        token: 'tok-1',
        prompt: 'What is your postcode?',
        schema: { kind: 'text' },
        timeout_seconds: 600,
        state_id: 'ask_postcode'
      },
      transcript: [{ step: 3, timestamp: '2026-12-02T10:00:00', message: 'Welcome' }],
      result: null
    });

    expect(state).toEqual({
      workflow_id: 'sfsm-dvla.change_of_address-1a2b3c4d',
      status: 'RUNNING',
      awaiting: {
        token: 'tok-1',
        prompt: 'What is your postcode?',
        schema: { kind: 'text' },
        timeout_seconds: 600,
        state_id: 'ask_postcode'
      },
      transcript: [{ step: 3, timestamp: '2026-12-02T10:00:00', message: 'Welcome' }],
      current_state: { process_id: 'main', state_id: 'ask_postcode' },
      result: null
    });
  });

  it('handles the minimal required fields only', () => {
    const state = toRunState({ execution_id: 'abc', status: 'Completed' });
    expect(state).toMatchObject({ workflow_id: 'abc', status: 'COMPLETED', awaiting: null, transcript: [] });
  });

  it('drops an awaiting object with no token', () => {
    expect(toRunState({ execution_id: 'abc', status: 'Running', awaiting: {} }).awaiting).toBeNull();
  });

  it('fills in transcript fields the engine omits', () => {
    const state = toRunState({
      execution_id: 'abc',
      status: 'Running',
      transcript: [{ text: 'hello' }, { message: { nested: true } }]
    });
    expect(state.transcript).toEqual([
      { step: 0, timestamp: '', message: 'hello' },
      { step: 1, timestamp: '', message: '{"nested":true}' }
    ]);
  });
});

describe('toActiveRun', () => {
  it('maps an execution summary', () => {
    expect(
      toActiveRun({ execution_id: 'abc', workflow_type: 'SFSMWorkflow', status: 'Running', start_time: '2026-12-02T10:00:00Z' })
    ).toEqual({ id: 'abc', status: 'RUNNING', workflow_type: 'SFSMWorkflow', start_time: '2026-12-02T10:00:00Z' });
  });
});

describe('numericWorkflowId', () => {
  it('accepts integers and digit strings only', () => {
    expect(numericWorkflowId(2)).toBe(2);
    expect(numericWorkflowId('12')).toBe(12);
    expect(numericWorkflowId('dvla.change_of_address')).toBeNull();
    expect(numericWorkflowId(1.5)).toBeNull();
    expect(numericWorkflowId(undefined)).toBeNull();
  });
});

describe('definitionIdFromRunId', () => {
  it('extracts the definition id from durable_poc-style run ids', () => {
    expect(definitionIdFromRunId('sfsm-dvla.change_of_address-8537ccb0')).toBe('dvla.change_of_address');
    expect(definitionIdFromRunId('9f6c0e7e-uuid')).toBeNull();
  });

  it('extracts the numeric workflow id from forms-<id>-… run ids', () => {
    expect(definitionIdFromRunId('forms-554-7c1d2e')).toBe('554');
  });
});
