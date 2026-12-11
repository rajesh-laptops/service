import "server-only";
import { revalidatePath } from "next/cache";

interface CacheEntry<T> {
  value: T;
  freshUntil: number;
  staleUntil: number;
}

const MAX_CACHE_ENTRIES = 250;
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

function setBounded<T>(store: Map<string, CacheEntry<unknown>>, key: string, entry: CacheEntry<T>): void {
  if (store.has(key)) store.delete(key);
  store.set(key, entry);
  while (store.size > MAX_CACHE_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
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
 * In-memory stale-while-revalidate (SWR) cache with in-flight deduplication, bounded size,
 * bounded timeout, and stale fallback. Keeps high-traffic public pages fast while Admin
 * mutations invalidate affected keys immediately.
 */
export async function getOrFetchPublic<T>(
  key: string,
  loader: () => Promise<T>,
  options: { ttlMs?: number; staleMs?: number; timeoutMs?: number } = {},
): Promise<T> {
  const { ttlMs = 60_000, staleMs = ttlMs > 0 ? ttlMs * 5 : 0, timeoutMs = 4_000 } = options;
  const store = getStore();
  const now = Date.now();
  const existing = store.get(key) as CacheEntry<T> | undefined;

  if (existing && existing.freshUntil > now) {
    return existing.value;
  }

  const refresh = (): Promise<T> => {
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
        if (ttlMs > 0) {
          const savedAt = Date.now();
          setBounded(store, key, { value, freshUntil: savedAt + ttlMs, staleUntil: savedAt + ttlMs + staleMs });
        }
        return value;
      } catch (err) {
        if (existing) return existing.value;
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
        inflight.delete(key);
      }
    })();

    inflight.set(key, task);
    return task;
  };

  // Serve warm stale data immediately while refreshing in the background.
  if (existing && existing.staleUntil > now) {
    void refresh().catch(() => undefined);
    return existing.value;
  }

  return refresh();
}

const KEY_PREFIX_MAP: Record<string, string[]> = {
  "public:refurbished": ["public:refurbished:"],
  "public:blog": ["public:blog:"],
  "public:laptops": ["public:laptop:"],
};

/** Clear cached public data (including related detail keys) immediately after Admin mutations. */
export function invalidatePublicCache(keys?: string[]): void {
  const store = getStore();
  if (!keys || keys.length === 0) {
    store.clear();
    return;
  }
  const prefixes: string[] = [];
  for (const k of keys) {
    store.delete(k);
    const extra = KEY_PREFIX_MAP[k];
    if (extra) prefixes.push(...extra);
  }
  if (prefixes.length > 0) {
    for (const entryKey of store.keys()) {
      if (prefixes.some((p) => entryKey.startsWith(p))) {
        store.delete(entryKey);
      }
    }
  }
}

const CACHE_KEY_ROUTES: Record<string, Array<{ path: string; type?: "page" | "layout" }>> = {
  "public:profile": [{ path: "/", type: "layout" }],
  "public:refurbished": [{ path: "/" }, { path: "/refurbished" }, { path: "/refurbished/[id]", type: "page" }],
  "public:reviews": [{ path: "/" }, { path: "/reviews" }],
  "public:customerReviews": [{ path: "/reviews" }],
  "public:media": [{ path: "/gallery" }],
  "public:blog": [{ path: "/blog" }, { path: "/blog/[slug]", type: "page" }],
  "public:laptops": [
    { path: "/laptops" },
    { path: "/laptops/new" },
    { path: "/laptops/refurbished" },
    { path: "/laptops/second-hand" },
    { path: "/laptops/[slug]", type: "page" },
  ],
};

/** Trigger Next.js ISR revalidation for public routes affected by an Admin mutation. */
export function revalidatePublicRoutes(keys?: string[]): void {
  if (!keys || keys.length === 0) return;
  const seen = new Set<string>();
  for (const key of keys) {
    const routes = CACHE_KEY_ROUTES[key];
    if (!routes) continue;
    for (const r of routes) {
      const sig = `${r.path}:${r.type ?? ""}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      try {
        if (r.type) revalidatePath(r.path, r.type);
        else revalidatePath(r.path);
      } catch {
        // Safely ignored outside a Next.js request context (e.g. unit tests).
      }
    }
  }
}
