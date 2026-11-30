"use client";

import { collection, doc, limit as qLimit, onSnapshot, query, type DocumentData, type QueryConstraint } from "firebase/firestore";
import { useEffect, useState } from "react";
import { getFirestoreDb } from "@/lib/firebase/client";
import { createLogger } from "@/lib/logging";

const log = createLogger("firestore");

export type LiveState<T> = { status: "loading"; data: undefined; error: undefined } | { status: "success"; data: T; error: undefined } | { status: "error"; data: undefined; error: Error };

/**
 * Real-time, bounded collection listener. Security rules enforce what each user can read, so
 * queries must include the ownership constraints (e.g. where("customerId", "==", cid)).
 * `enabled=false` keeps the hook idle until prerequisites (like the profile) are ready.
 */
export function useLiveCollection<T = DocumentData>(path: string | null, constraints: QueryConstraint[], deps: readonly unknown[], max = 500): LiveState<(T & { id: string })[]> {
  const [state, setState] = useState<LiveState<(T & { id: string })[]>>({ status: "loading", data: undefined, error: undefined });
  useEffect(() => {
    if (!path) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset while the listener changes
    setState({ status: "loading", data: undefined, error: undefined });
    let unsub = () => {};
    try {
      const q = query(collection(getFirestoreDb(), path), ...constraints, qLimit(max));
      unsub = onSnapshot(
        q,
        (snap) => setState({ status: "success", data: snap.docs.map((d) => ({ ...(d.data() as T), id: d.id })), error: undefined }),
        (error) => {
          log.warn("listen.failed", { path, code: (error as { code?: string }).code });
          setState({ status: "error", data: undefined, error });
        },
      );
    } catch (error) {
      setState({ status: "error", data: undefined, error: error as Error });
    }
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps provided by the caller
  }, [path, ...deps]);
  return state;
}

export function useLiveDoc<T = DocumentData>(path: string | null, deps: readonly unknown[] = []): LiveState<(T & { id: string }) | null> {
  const [state, setState] = useState<LiveState<(T & { id: string }) | null>>({ status: "loading", data: undefined, error: undefined });
  useEffect(() => {
    if (!path) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset while the listener changes
    setState({ status: "loading", data: undefined, error: undefined });
    let unsub = () => {};
    try {
      unsub = onSnapshot(
        doc(getFirestoreDb(), path),
        (snap) => setState({ status: "success", data: snap.exists() ? { ...(snap.data() as T), id: snap.id } : null, error: undefined }),
        (error) => setState({ status: "error", data: undefined, error }),
      );
    } catch (error) {
      setState({ status: "error", data: undefined, error: error as Error });
    }
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps provided by the caller
  }, [path, ...deps]);
  return state;
}
