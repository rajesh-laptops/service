import type { ApiResponse } from "@lsc/shared-types";

/**
 * Browser-side fetch wrapper that always resolves to the shared `ApiResponse<T>` envelope.
 * Network failures are converted to an INTERNAL error instead of throwing, so callers
 * never show a success message for an action that did not succeed.
 */
export async function apiRequest<T>(
  path: string,
  init?: Omit<RequestInit, "body"> & { json?: unknown },
): Promise<ApiResponse<T>> {
  const { json, headers, ...rest } = init ?? {};
  try {
    const res = await fetch(path, {
      ...rest,
      headers: {
        Accept: "application/json",
        ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as ApiResponse<T> | null;
    if (body && typeof body === "object" && "ok" in body) return body;
    return {
      ok: false,
      error: { code: "INTERNAL", message: `Unexpected response (${res.status}).` },
    };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: "INTERNAL",
        message: error instanceof Error ? error.message : "Network request failed.",
      },
    };
  }
}
