import { describe, expect, it } from 'vitest';
import { isRunningStatus, isTerminalStatus, normaliseStatus, statusLabel } from './status';

describe('normaliseStatus', () => {
  it.each([
    ['Running', 'RUNNING'],
    ['RUNNING', 'RUNNING'],
    ['Completed', 'COMPLETED'],
    ['Canceled', 'CANCELED'],
    ['Cancelled', 'CANCELED'],
    ['TimedOut', 'TIMED_OUT'],
    ['TIMED_OUT', 'TIMED_OUT'],
    ['WORKFLOW_EXECUTION_STATUS_TIMED_OUT', 'TIMED_OUT'],
    ['ContinuedAsNew', 'CONTINUED_AS_NEW'],
    ['Terminated', 'TERMINATED'],
    ['Failed', 'FAILED']
  ])('%s → %s', (input, expected) => {
    expect(normaliseStatus(input)).toBe(expected);
  });

  it('treats a missing status as running', () => {
    expect(normaliseStatus(null)).toBe('RUNNING');
    expect(normaliseStatus(undefined)).toBe('RUNNING');
  });

  it('upper-cases unknown statuses rather than dropping them', () => {
    expect(normaliseStatus('paused')).toBe('PAUSED');
  });
});

describe('isTerminalStatus / isRunningStatus', () => {
  it('counts every finished state as terminal', () => {
    for (const status of ['Completed', 'Failed', 'Canceled', 'Terminated', 'TimedOut']) {
      expect(isTerminalStatus(status)).toBe(true);
    }
  });

  it('does not count running or continued-as-new as terminal', () => {
    expect(isTerminalStatus('Running')).toBe(false);
    expect(isTerminalStatus('ContinuedAsNew')).toBe(false);
  });

  it('recognises running in any casing', () => {
    expect(isRunningStatus('Running')).toBe(true);
    expect(isRunningStatus('COMPLETED')).toBe(false);
  });
});

describe('statusLabel', () => {
  it('gives readable labels', () => {
    expect(statusLabel('TimedOut')).toBe('Timed out');
    expect(statusLabel('CANCELED')).toBe('Cancelled');
    expect(statusLabel('Completed')).toBe('Completed');
  });
});
