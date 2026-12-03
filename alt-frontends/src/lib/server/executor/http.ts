import { ExecutorError } from './types';

const DEFAULT_TIMEOUT_MS = 15_000;

/** FastAPI error bodies carry `detail` as a string or a list of validation errors. */
export function errorDetail(payload: unknown, fallback: string): string {
  if (typeof payload === 'object' && payload !== null && 'detail' in payload) {
    const detail = (payload as { detail: unknown }).detail;
    return typeof detail === 'string' ? detail : JSON.stringify(detail);
  }
  return fallback;
}

/**
 * JSON request to an upstream service. Network failures become 502s and
 * upstream errors keep their status, so the `/api/engine` routes can pass them
 * straight back to the browser.
 */
export async function requestJson<T>(
  service: string,
  url: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch
): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      ...init,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...init.headers },
      signal: init.signal ?? AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ExecutorError(502, `Could not reach the ${service}: ${reason}`);
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ExecutorError(
      response.status,
      errorDetail(payload, `${service} returned ${response.status} ${response.statusText}`.trim())
    );
  }
  return payload as T;
}
