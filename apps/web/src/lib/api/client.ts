import type { ApiResponse } from "@lsc/shared-types";

/** Low-level JSON request that always resolves to the shared envelope (network errors & timeouts included). */
export async function apiRequest<T>(
  path: string,
  init?: Omit<RequestInit, "body"> & { json?: unknown; timeoutMs?: number },
): Promise<ApiResponse<T>> {
  const { json, headers, timeoutMs = 15_000, signal, ...rest } = init ?? {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("Request timed out. Please try again.")), timeoutMs);
  const onAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const res = await fetch(path, {
      ...rest,
      headers: { Accept: "application/json", ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: json !== undefined ? JSON.stringify(json) : undefined,
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    });
    const body = (await res.json().catch(() => null)) as ApiResponse<T> | null;
    if (body && typeof body === "object" && "ok" in body) return body;
    // A non-JSON body usually means the request never reached this app's API (proxy/routing/HTML error page).
    return { ok: false, error: { code: "INTERNAL", rule: "INVALID_RESPONSE", message: `Unexpected response (${res.status}).` } };
  } catch (error) {
    const timedOut = controller.signal.aborted && !signal?.aborted;
    return {
      ok: false,
      error: {
        code: "INTERNAL",
        rule: timedOut ? "TIMEOUT" : "NETWORK",
        message: timedOut ? "Request timed out. Please try again." : error instanceof Error ? error.message : "Network request failed.",
      },
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

/**
 * Supplies the signed-in user's Firebase ID token (registered once by the AuthProvider). It reads
 * Firebase Auth directly — after Auth has finished restoring the session — so a request never goes
 * out anonymous just because React state was mid-update. `force` refreshes an expired token.
 */
type TokenProvider = (force?: boolean) => Promise<string | null>;
let tokenProvider: TokenProvider | null = null;
export function setAuthTokenProvider(provider: TokenProvider | null) {
  tokenProvider = provider;
}

/**
 * Call a backend command. The current user's ID token is attached automatically when signed in
 * (pass `null` to send a request explicitly without a token, e.g. public pages).
 */
export async function runCommand<T>(
  name: string,
  input: unknown = {},
  idToken?: string | null,
  options?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<ApiResponse<T>> {
  let token = idToken === undefined && tokenProvider ? await tokenProvider().catch(() => null) : (idToken ?? null);
  const send = () =>
    apiRequest<T>(`/api/commands/${encodeURIComponent(name)}`, {
      method: "POST",
      json: input,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      timeoutMs: options?.timeoutMs ?? 25_000,
      signal: options?.signal,
    });
  let res = await send();
  // Rejected as signed-out while a session exists (token expired or revoked-and-reissued): get a
  // fresh token from Firebase once and repeat, instead of telling a signed-in person to sign in.
  if (!res.ok && res.error.code === "UNAUTHENTICATED" && idToken !== null && tokenProvider && !options?.signal?.aborted) {
    const fresh = await tokenProvider(true).catch(() => null);
    if (fresh) {
      token = fresh;
      res = await send();
    }
  }
  // Saves that carry a clientRequestId are idempotent on the server (the same id always maps to
  // the same record), so a dropped connection or timeout is retried once automatically instead of
  // showing an error for a save that actually succeeded — and never creates a duplicate.
  const idempotent = !!input && typeof input === "object" && typeof (input as { clientRequestId?: unknown }).clientRequestId === "string";
  if (!res.ok && idempotent && !options?.signal?.aborted && (res.error.rule === "TIMEOUT" || res.error.rule === "NETWORK")) return send();
  return res;
}

export function newRequestId(): string {
  return (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).replace(/-/g, "");
}
