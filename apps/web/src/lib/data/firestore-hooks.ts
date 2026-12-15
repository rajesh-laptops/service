"use client";

import { collection, doc, limit as qLimit, onSnapshot, query, type DocumentData, type QueryConstraint } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { getFirestoreDb } from "@/lib/firebase/firestore";
import { createLogger } from "@/lib/logging";

const log = createLogger("firestore");

export type LiveState<T> = { status: "loading"; data: undefined; error: undefined } | { status: "success"; data: T; error: undefined } | { status: "error"; data: undefined; error: Error };

interface OrderSpec {
  segments: string[];
  direction: "asc" | "desc";
}

function extractOrderSpecs(constraints: QueryConstraint[]): { filters: QueryConstraint[]; orders: OrderSpec[] } {
  const filters: QueryConstraint[] = [];
  const orders: OrderSpec[] = [];
  for (const c of constraints) {
    const raw = c as unknown as { type?: string; _field?: { segments?: string[] }; _direction?: "asc" | "desc" };
    if (raw?.type === "orderBy" && Array.isArray(raw._field?.segments) && raw._field.segments.length > 0) {
      orders.push({ segments: raw._field.segments, direction: raw._direction === "desc" ? "desc" : "asc" });
    } else {
      filters.push(c);
    }
  }
  return { filters, orders };
}

function readField(obj: Record<string, unknown>, segments: string[]): unknown {
  let cur: unknown = obj;
  for (const seg of segments) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

function toSortableValue(val: unknown): number | string {
  if (val == null) return "";
  if (typeof val === "object" && "toMillis" in val && typeof (val as { toMillis: unknown }).toMillis === "function") {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (val instanceof Date) return val.getTime();
  if (typeof val === "number") return val;
  if (typeof val === "boolean") return val ? 1 : 0;
  return String(val);
}

function sortDocs<T>(rows: (T & { id: string })[], orders: OrderSpec[]): (T & { id: string })[] {
  if (!orders.length) return rows;
  return [...rows].sort((a, b) => {
    for (const o of orders) {
      const av = toSortableValue(readField(a as unknown as Record<string, unknown>, o.segments));
      const bv = toSortableValue(readField(b as unknown as Record<string, unknown>, o.segments));
      let cmp = 0;
      if (typeof av === "number" && typeof bv === "number") cmp = av - bv;
      else cmp = String(av).localeCompare(String(bv));
      if (cmp !== 0) return o.direction === "desc" ? -cmp : cmp;
    }
    return 0;
  });
}

/**
 * Real-time, bounded collection listener. Security rules enforce what each user can read, so
 * queries must include the ownership constraints (e.g. where("customerId", "==", cid)).
 * `enabled=false` keeps the hook idle until prerequisites (like the profile) are ready.
 * If a composite index is not yet built (`failed-precondition`), falls back to the filter-only
 * query (preserving all security-rule constraints) and sorts client-side.
 */
/** Records an admin deleted (added by mistake) stay in the database for the audit trail but never appear in lists. */
const SOFT_DELETED = new Set(["serviceJobs", "dealerProducts"]);
function visibleRows<R>(path: string | null, rows: R[]): R[] {
  const name = path?.split("/").at(-1) ?? "";
  return SOFT_DELETED.has(name) ? rows.filter((r) => (r as { deleted?: boolean }).deleted !== true) : rows;
}

export function useLiveCollection<T = DocumentData>(path: string | null, constraints: QueryConstraint[], deps: readonly unknown[], max = 500): LiveState<(T & { id: string })[]> {
  const [state, setState] = useState<LiveState<(T & { id: string })[]>>({ status: "loading", data: undefined, error: undefined });
  useEffect(() => {
    if (!path) return;
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset while the listener changes
    setState({ status: "loading", data: undefined, error: undefined });
    let unsub = () => {};
    try {
      const colRef = collection(getFirestoreDb(), path);
      const q = query(colRef, ...constraints, qLimit(max));
      unsub = onSnapshot(
        q,
        (snap) => {
          if (!active) return;
          setState({ status: "success", data: visibleRows(path, snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }))), error: undefined });
        },
        (error) => {
          if (!active) return;
          const code = (error as { code?: string }).code;
          const { filters, orders } = extractOrderSpecs(constraints);
          if (code === "failed-precondition" && orders.length > 0 && filters.length > 0) {
            unsub();
            const fallbackQuery = query(colRef, ...filters, qLimit(max));
            unsub = onSnapshot(
              fallbackQuery,
              (snap) => {
                if (!active) return;
                const rows = visibleRows(path, snap.docs.map((d) => ({ ...(d.data() as T), id: d.id })));
                setState({ status: "success", data: sortDocs(rows, orders), error: undefined });
              },
              (fallbackError) => {
                if (!active) return;
                log.warn("listen.failed", { path, code: (fallbackError as { code?: string }).code });
                setState({ status: "error", data: undefined, error: fallbackError });
              },
            );
            return;
          }
          log.warn("listen.failed", { path, code });
          setState({ status: "error", data: undefined, error });
        },
      );
    } catch (error) {
      setState({ status: "error", data: undefined, error: error as Error });
    }
    return () => {
      active = false;
      unsub();
    };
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

/**
 * Staff profiles, live — without incomplete records. An empty `staffProfiles` document (only a job
 * counter, no name or status) could be left behind when a repair was assigned to the admin; such a
 * record is not a staff member and must not appear in, or break, staff and attendance screens.
 */
export function useStaffProfiles<T extends { name?: string | null } = { name?: string | null }>(path: "staffProfiles" | null, constraints: QueryConstraint[], deps: readonly unknown[], max = 500): LiveState<(T & { id: string })[]> {
  const state = useLiveCollection<T>(path, constraints, deps, max);
  const data = useMemo(() => state.data?.filter((s) => typeof s.name === "string" && s.name.trim().length > 0), [state.data]);
  return useMemo(() => (state.data ? { ...state, data } : state) as LiveState<(T & { id: string })[]>, [state, data]);
}
