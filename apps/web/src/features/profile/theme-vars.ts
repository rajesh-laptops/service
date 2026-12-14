/**
 * Profile theme → CSS variables. Server-safe (no "use client"), so the public profile page can call
 * it while rendering on the server; the client card imports it from here too.
 */
import type { ProfileTheme } from "@lsc/constants";
import type { CSSProperties } from "react";

export function readableOn(hex: string) {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.45 ? "#0B1220" : "#FFFFFF";
}

const FONTS: Record<ProfileTheme["font"], string> = {
  sans: "var(--font-sans, ui-sans-serif, system-ui, sans-serif)",
  serif: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI", system-ui, sans-serif',
  mono: 'ui-monospace, "SF Mono", "Cascadia Code", "Roboto Mono", monospace',
};

/** CSS variables for a theme (used by the card and the public page background). */
export function themeVars(t: ProfileTheme): CSSProperties {
  const dark = t.background === "dark";
  const surface = dark ? "#0F172A" : t.background === "tinted" ? `color-mix(in srgb, ${t.accent} 7%, #ffffff)` : "#FFFFFF";
  return {
    "--p-accent": t.accent,
    "--p-on-accent": readableOn(t.accent),
    "--p-surface": surface,
    "--p-fg": dark ? "#F8FAFC" : "#0B1220",
    "--p-muted": dark ? "#94A3B8" : "#475569",
    "--p-border": dark ? "rgb(255 255 255 / 0.12)" : "rgb(15 23 42 / 0.10)",
    "--p-soft": `color-mix(in srgb, ${t.accent} ${dark ? 22 : 12}%, transparent)`,
    "--p-page": dark ? "#020617" : t.background === "gradient" ? `linear-gradient(160deg, color-mix(in srgb, ${t.accent} 18%, #ffffff), #ffffff 55%)` : `radial-gradient(80% 60% at 50% 0%, color-mix(in srgb, ${t.accent} 12%, transparent), transparent)`,
    fontFamily: FONTS[t.font],
  } as CSSProperties;
}
