"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { isDemoPreviewEnabled } from "@/lib/env/client-env";

/**
 * Demo preview mode — lets reviewers see populated layouts WITHOUT touching Firebase.
 * Demo records live only in src/features/demo/data.ts, are clearly labeled in the UI,
 * and are never written anywhere. State is per browser tab (sessionStorage).
 */
interface DemoModeContextValue {
  available: boolean;
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

const DemoModeContext = createContext<DemoModeContextValue | null>(null);
export const DEMO_STORAGE_KEY = "lsc-demo-preview";

export function DemoModeProvider({
  children,
  available = isDemoPreviewEnabled(),
}: {
  children: ReactNode;
  available?: boolean;
}) {
  const [enabled, setEnabledState] = useState(false);

  useEffect(() => {
    if (!available) return;
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser-only storage
      setEnabledState(window.sessionStorage.getItem(DEMO_STORAGE_KEY) === "1");
    } catch {
      // ignore
    }
  }, [available]);

  const setEnabled = useCallback(
    (next: boolean) => {
      if (!available) return;
      setEnabledState(next);
      try {
        if (next) window.sessionStorage.setItem(DEMO_STORAGE_KEY, "1");
        else window.sessionStorage.removeItem(DEMO_STORAGE_KEY);
      } catch {
        // ignore
      }
    },
    [available],
  );

  const value = useMemo(
    () => ({ available, enabled: available && enabled, setEnabled }),
    [available, enabled, setEnabled],
  );
  return <DemoModeContext.Provider value={value}>{children}</DemoModeContext.Provider>;
}

export function useDemoMode(): DemoModeContextValue {
  const ctx = useContext(DemoModeContext);
  if (!ctx) throw new Error("useDemoMode must be used inside <DemoModeProvider>.");
  return ctx;
}
