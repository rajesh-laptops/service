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
 * Deep-copies database results into plain data that can be passed from Server to Client
 * Components: Firestore Timestamps (and Dates) become ISO strings; class instances and
 * null-prototype objects become plain objects. Without this, a page such as /gallery crashes
 * with "Only plain objects ... can be passed to Client Components".
 */
export function toPlain<T>(value: T): T {
  return convert(value) as T;
}

function convert(v: unknown): unknown {
  if (v === null || typeof v !== "object") return v;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  const ts = v as { toDate?: unknown; _seconds?: unknown; seconds?: unknown; _nanoseconds?: unknown; nanoseconds?: unknown };
  if (typeof ts.toDate === "function") {
    try {
      return (ts.toDate as () => Date)().toISOString();
    } catch {
      return null;
    }
  }
  if (Array.isArray(v)) return v.map(convert);
  const sec = typeof ts._seconds === "number" ? ts._seconds : typeof ts.seconds === "number" && ("nanoseconds" in ts) ? ts.seconds : null;
  const keys = Object.keys(v);
  if (sec !== null && keys.length <= 2) {
    const ns = (typeof ts._nanoseconds === "number" ? ts._nanoseconds : typeof ts.nanoseconds === "number" ? ts.nanoseconds : 0) as number;
    return new Date(sec * 1000 + Math.floor(ns / 1e6)).toISOString();
  }
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const val = (v as Record<string, unknown>)[k];
    if (typeof val === "function" || typeof val === "symbol" || val === undefined) continue;
    out[k] = convert(val);
  }
  return out;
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
        loader().then(toPlain),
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
