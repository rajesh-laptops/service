import "server-only";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const STORE_KEY = Symbol.for("lsc.web.publicCache");
const INFLIGHT_KEY = Symbol.for("lsc.web.publicCacheInflight");

type GlobalWithCache = typeof globalThis & {
  [STORE_KEY]?: Map<string, CacheEntry<unknown>>;
  [INFLIGHT_KEY]?: Map<string, Promise<unknown>>;
};

function getStore(): Map<string, CacheEntry<unknown>> {
  const g = globalThis as GlobalWithCache;
  if (!g[STORE_KEY]) g[STORE_KEY] = new Map();
  return g[STORE_KEY];
}

function getInflight(): Map<string, Promise<unknown>> {
  const g = globalThis as GlobalWithCache;
  if (!g[INFLIGHT_KEY]) g[INFLIGHT_KEY] = new Map();
  return g[INFLIGHT_KEY];
}

/**
 * In-memory TTL cache with in-flight deduplication, bounded timeout, and stale fallback.
 * Dramatically speeds up SSR for public pages while keeping Admin updates fresh via invalidation.
 */
export async function getOrFetchPublic<T>(
  key: string,
  loader: () => Promise<T>,
  options: { ttlMs?: number; timeoutMs?: number } = {},
): Promise<T> {
  const { ttlMs = 60_000, timeoutMs = 4_000 } = options;
  const store = getStore();
  const now = Date.now();
  const existing = store.get(key) as CacheEntry<T> | undefined;
  if (existing && existing.expiresAt > now) {
    return existing.value;
  }

  const inflight = getInflight();
  const pending = inflight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const task = (async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const value = await Promise.race([
        loader(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Public loader "${key}" timed out after ${timeoutMs}ms`)), timeoutMs);
        }),
      ]);
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    } catch (err) {
      // Serve stale cached data if available instead of failing or hanging SSR.
      if (existing) return existing.value;
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
      inflight.delete(key);
    }
  })();

  inflight.set(key, task);
  return task;
}

/** Clear cached public data immediately after Admin mutations. */
export function invalidatePublicCache(keys?: string[]): void {
  const store = getStore();
  if (!keys || keys.length === 0) {
    store.clear();
    return;
  }
  for (const k of keys) store.delete(k);
}
