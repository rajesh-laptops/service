"use client";

import { useEffect } from "react";

const RELOAD_FLAG = "lr-device-policy-reload";

/**
 * Customer pages send `Permissions-Policy: camera=(), microphone=()`; work areas allow them.
 * A browser keeps the policy of the page it first loaded, so arriving in a work area by an
 * in-app link (e.g. from a public page) would leave the camera blocked for attendance.
 * This reloads the work area once so it gets its own policy. Nothing is asked here: the
 * browser only prompts when the camera or microphone is actually used.
 */
export function DevicePolicyGuard() {
  useEffect(() => {
    const policy = (document as Document & { featurePolicy?: { allowsFeature: (f: string) => boolean } }).featurePolicy;
    if (!policy?.allowsFeature) return;
    try {
      if (policy.allowsFeature("camera")) {
        sessionStorage.removeItem(RELOAD_FLAG);
        return;
      }
      if (sessionStorage.getItem(RELOAD_FLAG) === "1") return; // never loop
      sessionStorage.setItem(RELOAD_FLAG, "1");
      window.location.reload();
    } catch {
      /* storage blocked: leave as is */
    }
  }, []);
  return null;
}
