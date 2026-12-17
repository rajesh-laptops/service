"use client";

import type { User } from "firebase/auth";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { effectiveStaffPermissions } from "@lsc/business-rules";
import type { UserDoc } from "@lsc/shared-types";
import { runCommand, setAuthTokenProvider } from "@/lib/api/client";
import { isFirebaseClientConfigured } from "@/lib/firebase/config";
import { createLogger } from "@/lib/logging";
import { currentIdToken } from "@/lib/firebase/token";

const log = createLogger("auth");

export type AuthStatus = "loading" | "signed_out" | "signed_in" | "unregistered" | "not_configured";

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  profile: UserDoc | null;
  /** Fresh ID token for API calls (null when signed out). */
  getToken: () => Promise<string | null>;
  /** Called right after a successful sign-in: links the profile and creates the server session. */
  completeSignIn: (opts?: { remember?: boolean }) => Promise<UserDoc>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

/** Sign-in failure with the server's error code, so the UI can show the precise reason. */
export class SignInError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const configured = isFirebaseClientConfigured();
  const [status, setStatus] = useState<AuthStatus>(configured ? "loading" : "not_configured");
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserDoc | null>(null);

  const lastProfileError = useRef<{ code: string; message: string } | null>(null);
  const loadProfile = useCallback(async (u: User): Promise<UserDoc | null> => {
    lastProfileError.current = null;
    const res = await runCommand<{ user: UserDoc; claimsUpdated: boolean }>("getCurrentUserProfile", {}, await u.getIdToken());
    if (!res.ok) {
      lastProfileError.current = res.error;
      log.warn("profile.unavailable", { code: res.error.code });
      setStatus(res.error.code === "FORBIDDEN" ? "unregistered" : "signed_in");
      setProfile(null);
      return null;
    }
    if (res.data.claimsUpdated) await u.getIdToken(true);
    // Every staff member always has invoice & payment work (same rule as the server and database rules).
    const loaded = res.data.user.role === "staff" ? { ...res.data.user, permissions: effectiveStaffPermissions(res.data.user.permissions ?? []) } : res.data.user;
    setProfile(loaded);
    setStatus("signed_in");
    return loaded;
  }, []);

  // Uid whose profile is loaded (a ref, so hourly token refreshes don't re-fetch the profile).
  const loadedUid = useRef<string | null>(null);
  useEffect(() => {
    if (!configured) return;
    // One token source for every API call: Firebase Auth itself, once it has restored the session.
    setAuthTokenProvider((force) => currentIdToken(force));
    let unsubscribe: (() => void) | null = null;
    let cancelled = false;
    const start = async () => {
      // Firebase (~190 KB) is downloaded here, not in the first page bundle.
      const [{ getFirebaseAuth }, { onIdTokenChanged }] = await Promise.all([import("@/lib/firebase/client"), import("firebase/auth")]);
      if (cancelled) return;
      unsubscribe = onIdTokenChanged(getFirebaseAuth(), (u) => {
        setUser(u);
        if (!u) {
          loadedUid.current = null;
          setProfile(null);
          setStatus("signed_out");
        } else if (loadedUid.current !== u.uid) {
          loadedUid.current = u.uid;
          void loadProfile(u);
        }
      });
    };
    // Portals and login need the session at once; public pages first finish rendering for the customer.
    const portal = /^\/(admin|staff|dealer|login|register|invite)/.test(window.location.pathname);
    let idle: number | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (portal) void start();
    else if ("requestIdleCallback" in window) idle = window.requestIdleCallback(() => void start(), { timeout: 2500 });
    else timer = setTimeout(() => void start(), 1200);
    return () => {
      cancelled = true;
      if (idle !== null) window.cancelIdleCallback(idle);
      if (timer) clearTimeout(timer);
      unsubscribe?.();
      setAuthTokenProvider(null);
    };
  }, [configured, loadProfile]);

  const getToken = useCallback(async () => (configured ? currentIdToken() : null), [configured]);

  const completeSignIn = useCallback(async (opts?: { remember?: boolean }) => {
    const { getFirebaseAuth } = await import("@/lib/firebase/client");
    const u = getFirebaseAuth().currentUser;
    if (!u) throw new Error("Not signed in");
    const p = await loadProfile(u);
    if (!p) {
      const e = lastProfileError.current;
      throw new SignInError(e?.code ?? "FORBIDDEN", e?.message ?? "This account is not registered. Contact the service center.");
    }
    const res = await fetch("/api/auth/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: await u.getIdToken(true), remember: opts?.remember ?? true }) });
    const body = (await res.json().catch(() => null)) as { ok: boolean; error?: { code: string; message: string } } | null;
    if (!body?.ok) throw new SignInError(body?.error?.code ?? "INTERNAL", body?.error?.message ?? "Could not start a secure session.");
    return p;
  }, [loadProfile]);

  const signOut = useCallback(async () => {
    // Stop pushes to this device for the account that is signing out (needs the session, so first).
    await import("@/lib/notifications/device").then((m) => m.disablePushForSignOut()).catch(() => undefined);
    await fetch("/api/auth/session", { method: "DELETE" }).catch(() => undefined);
    if (configured) {
      const [{ getFirebaseAuth }, { signOut: fbSignOut }] = await Promise.all([import("@/lib/firebase/client"), import("firebase/auth")]);
      await fbSignOut(getFirebaseAuth());
    }
    router.push("/login");
    router.refresh();
  }, [configured, router]);

  const refreshProfile = useCallback(async () => {
    if (user) await loadProfile(user);
  }, [user, loadProfile]);

  const value = useMemo(() => ({ status, user, profile, getToken, completeSignIn, signOut, refreshProfile }), [status, user, profile, getToken, completeSignIn, signOut, refreshProfile]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>.");
  return ctx;
}
