// One vocabulary for run status across the mock executor and the real
// Workflow Execution Engine. The engine reports Temporal statuses in whichever
// casing its source produced ("Running", "RUNNING",
// "WORKFLOW_EXECUTION_STATUS_TIMED_OUT"…); everything in this app compares
// against the upper-snake forms below.

export type RunStatus =
  | 'RUNNING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELED'
  | 'TERMINATED'
  | 'TIMED_OUT'
  | 'CONTINUED_AS_NEW';

const ALIASES: Record<string, RunStatus> = {
  RUNNING: 'RUNNING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  CANCELED: 'CANCELED',
  CANCELLED: 'CANCELED',
  TERMINATED: 'TERMINATED',
  TIMEDOUT: 'TIMED_OUT',
  CONTINUEDASNEW: 'CONTINUED_AS_NEW'
};

const TERMINAL = new Set<string>(['COMPLETED', 'FAILED', 'CANCELED', 'TERMINATED', 'TIMED_OUT']);

const LABELS: Record<RunStatus, string> = {
  RUNNING: 'In progress',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
  CANCELED: 'Cancelled',
  TERMINATED: 'Terminated',
  TIMED_OUT: 'Timed out',
  CONTINUED_AS_NEW: 'Continued'
};

/** Maps any engine/mock status string onto a `RunStatus`; unknown values are upper-cased and passed through. */
export function normaliseStatus(status: string | null | undefined): string {
  if (!status) return 'RUNNING';
  const squashed = status
    .toUpperCase()
    .replace(/^WORKFLOW_EXECUTION_STATUS_/, '')
    .replace(/[^A-Z]/g, '');
  return ALIASES[squashed] ?? status.toUpperCase();
}

export function isTerminalStatus(status: string | null | undefined): boolean {
  return TERMINAL.has(normaliseStatus(status));
}

export function isRunningStatus(status: string | null | undefined): boolean {
  return normaliseStatus(status) === 'RUNNING';
}

export function statusLabel(status: string | null | undefined): string {
  const normalised = normaliseStatus(status);
  return LABELS[normalised as RunStatus] ?? normalised;
}
