"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { SIDEBAR_COOKIE } from "@/config/shell";
import type { NavGroup, Portal } from "@/config/navigation";

interface ShellContextValue {
  portal: Portal;
  navigation: NavGroup[];
  collapsed: boolean;
  toggleCollapsed: () => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  signOutOpen: boolean;
  setSignOutOpen: (open: boolean) => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function ShellProvider({ portal, navigation, initialCollapsed, children }: { portal: Portal; navigation: NavGroup[]; initialCollapsed: boolean; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const toggleCollapsed = useCallback(() => setCollapsed((p) => !p), []);
  useEffect(() => {
    document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  }, [collapsed]);
  const value = useMemo(
    () => ({ portal, navigation, collapsed, toggleCollapsed, mobileOpen, setMobileOpen, searchOpen, setSearchOpen, signOutOpen, setSignOutOpen }),
    [portal, navigation, collapsed, toggleCollapsed, mobileOpen, searchOpen, signOutOpen],
  );
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellContextValue {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used inside <ShellProvider>.");
  return ctx;
}
