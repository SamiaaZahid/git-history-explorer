/**
 * Lightweight client-side cache and in-flight request deduplication for API JSON responses.
 */

const responseCache = new Map<string, unknown>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const MAX_CLIENT_CACHE_ENTRIES = 64;

function setResponseCache(key: string, value: unknown): void {
  if (responseCache.size >= MAX_CLIENT_CACHE_ENTRIES) {
    const oldest = responseCache.keys().next().value;
    if (oldest) responseCache.delete(oldest);
  }
  responseCache.set(key, value);
}

/**
 * Fetches JSON from `url` with cache-first lookup and in-flight deduplication keyed by `cacheKey`.
 */
export async function fetchJsonCached<T>(
  cacheKey: string,
  url: string,
  fallbackError = "Request failed."
): Promise<T> {
  if (responseCache.has(cacheKey)) {
    return responseCache.get(cacheKey) as T;
  }

  const existing = inFlightRequests.get(cacheKey);
  if (existing) {
    return existing as Promise<T>;
  }

  const req = fetch(url)
    .then(async (res) => {
      const data = (await res.json()) as T & { message?: string };
      if (!res.ok) {
        throw new Error(data.message ?? fallbackError);
      }
      setResponseCache(cacheKey, data);
      return data;
    })
    .finally(() => {
      inFlightRequests.delete(cacheKey);
    });

  inFlightRequests.set(cacheKey, req);
  return req;
}
