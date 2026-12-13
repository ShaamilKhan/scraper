// One fetch wrapper for every adapter: timeout, status check, and a readable error.

export class SourceError extends Error {}

export async function getJson<T>(url: string, timeoutMs = 20000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'application/json' } });
  } catch (e) {
    const timedOut = e instanceof DOMException && e.name === 'TimeoutError';
    throw new SourceError(timedOut ? 'Timed out' : 'Network or CORS error');
  }
  if (res.status === 404) throw new SourceError('Board not found');
  if (res.status === 429) throw new SourceError('Rate limited, try again in a minute');
  if (!res.ok) throw new SourceError(`HTTP ${res.status}`);
  try {
    return (await res.json()) as T;
  } catch {
    throw new SourceError('Response was not valid JSON');
  }
}
