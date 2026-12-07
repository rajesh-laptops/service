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

/** Call a backend command, attaching the current user's ID token when signed in. */
export async function runCommand<T>(
  name: string,
  input: unknown = {},
  idToken?: string | null,
  options?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<ApiResponse<T>> {
  const send = () =>
    apiRequest<T>(`/api/commands/${encodeURIComponent(name)}`, {
      method: "POST",
      json: input,
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
      timeoutMs: options?.timeoutMs ?? 25_000,
      signal: options?.signal,
    });
  const res = await send();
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
