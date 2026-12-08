"use client";

import { useCallback, useRef, useState } from "react";

/**
 * State with undo / redo / reset. Rapid changes (dragging a colour picker or slider) within
 * `coalesceMs` merge into one undo step, so Undo goes back a whole action, not one pixel.
 */
export function useHistory<T>(initial: T, coalesceMs = 500) {
  const [state, setState] = useState({ past: [] as T[], present: initial, future: [] as T[] });
  const last = useRef<{ at: number; key: string | null }>({ at: 0, key: null });

  const set = useCallback(
    (next: T | ((prev: T) => T), key: string | null = null) => {
      setState((s) => {
        const value = typeof next === "function" ? (next as (p: T) => T)(s.present) : next;
        if (Object.is(value, s.present)) return s;
        const now = Date.now();
        const merge = key !== null && last.current.key === key && now - last.current.at < coalesceMs;
        last.current = { at: now, key };
        return { past: merge ? s.past : [...s.past.slice(-99), s.present], present: value, future: [] };
      });
    },
    [coalesceMs],
  );
  const undo = useCallback(() => setState((s) => (s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1]!, future: [s.present, ...s.future] } : s)), []);
  const redo = useCallback(() => setState((s) => (s.future.length ? { past: [...s.past, s.present], present: s.future[0]!, future: s.future.slice(1) } : s)), []);
  /** Replace without an undo step (e.g. after loading from the server). */
  const replace = useCallback((value: T) => setState({ past: [], present: value, future: [] }), []);
  /** Reset to a value, as an undoable step. */
  const reset = useCallback((value: T) => setState((s) => ({ past: [...s.past, s.present], present: value, future: [] })), []);

  return { value: state.present, set, undo, redo, replace, reset, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}
