"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toAppError } from "@/lib/errors";
import { createLogger } from "@/lib/logging";

const log = createLogger("data");

export type AsyncResource<T> =
  | { status: "loading"; data: undefined; error: undefined; reload: () => void }
  | { status: "success"; data: T; error: undefined; reload: () => void }
  | { status: "error"; data: undefined; error: Error; reload: () => void };

/**
 * Minimal loader hook with explicit loading / error / success states and stale-response
 * protection. Repositories (src/features/* /api) provide the loader; components never
 * talk to Firebase directly.
 */
export function useAsyncResource<T>(
  loader: () => Promise<T>,
  deps: readonly unknown[],
): AsyncResource<T> {
  const [state, setState] = useState<{
    status: "loading" | "success" | "error";
    data?: T;
    error?: Error;
  }>({ status: "loading" });
  const [nonce, setNonce] = useState(0);
  const loaderRef = useRef(loader);
  useEffect(() => {
    loaderRef.current = loader;
  });

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset to loading when inputs change
    setState({ status: "loading" });
    loaderRef
      .current()
      .then((data) => {
        if (!cancelled) setState({ status: "success", data });
      })
      .catch((err: unknown) => {
        const error = toAppError(err);
        log.error("load_failed", { code: error.code, error: err });
        if (!cancelled) setState({ status: "error", error });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps are provided by the caller
  }, [...deps, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload } as AsyncResource<T>;
}
