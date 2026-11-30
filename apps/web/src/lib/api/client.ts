import type { ApiResponse } from "@lsc/shared-types";

/** Low-level JSON request that always resolves to the shared envelope (network errors included). */
export async function apiRequest<T>(path: string, init?: Omit<RequestInit, "body"> & { json?: unknown }): Promise<ApiResponse<T>> {
  const { json, headers, ...rest } = init ?? {};
  try {
    const res = await fetch(path, {
      ...rest,
      headers: { Accept: "application/json", ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: json !== undefined ? JSON.stringify(json) : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as ApiResponse<T> | null;
    if (body && typeof body === "object" && "ok" in body) return body;
    return { ok: false, error: { code: "INTERNAL", message: `Unexpected response (${res.status}).` } };
  } catch (error) {
    return { ok: false, error: { code: "INTERNAL", message: error instanceof Error ? error.message : "Network request failed." } };
  }
}

/** Call a backend command, attaching the current user's ID token when signed in. */
export async function runCommand<T>(name: string, input: unknown = {}, idToken?: string | null): Promise<ApiResponse<T>> {
  return apiRequest<T>(`/api/commands/${encodeURIComponent(name)}`, {
    method: "POST",
    json: input,
    headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
  });
}

export function newRequestId(): string {
  return (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).replace(/-/g, "");
}
