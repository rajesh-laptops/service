# Design system

Source of truth: [`apps/web/src/app/globals.css`](../../apps/web/src/app/globals.css) (Tailwind v4 `@theme` tokens).

## Color tokens (light / dark)

| Token              | Light     | Dark      | Use                                              |
| ------------------ | --------- | --------- | ------------------------------------------------ |
| `navy` / `sidebar` | `#0F172A` | `#090E18` | Sidebar, tooltips, dark brand headers            |
| `primary`          | `#334E68` | `#527190` | Sophisticated slate-blue primary surfaces/links  |
| `brand-accent`     | `#F97316` | `#F97316` | Strategic vibrant orange CTAs, active indicators |
| `success`          | `#15803D` | `#22C55E` | Positive status                                  |
| `warning`          | `#D97706` | `#F59E0B` | Attention status                                 |
| `destructive`      | `#DC2626` | `#EF4444` | Errors, destructive actions                      |
| `background`       | `#F8FAFC` | `#0B111C` | Page canvas                                      |
| `card`             | `#FFFFFF` | `#111827` | Elevated cards and panels                        |
| `foreground`       | `#0F172A` | `#F1F5F9` | Primary text                                     |
| `muted-foreground` | `#475569` | `#94A3B8` | Secondary text                                   |
| `border`           | `#E2E8F0` | `#1F2937` | Borders and hairline dividers                    |

Soft variants (`*-soft`, `*-soft-foreground`) are used for badges and icon tiles. Status is never
conveyed by color alone — every badge carries a dot indicator and explicit translated text label.
Vibrant orange (`#F97316`) is reserved strategically for primary actions, active navigation
indicators, selected states, and key highlights.

## Typography

Inter Variable (self-hosted via Fontsource) with Noto Sans Telugu and Noto Sans Devanagari fallbacks for
correct Indic shaping. `:lang(te)` / `:lang(hi)` increase line height for matras and conjuncts.
Scale: 11px section labels, 13px dense UI, 14px body, 15px card titles, 20–24px page titles.
Numerical KPIs, totals, dates, and table figures use `tabular-nums`.

## Shape, depth, motion

- Radius: 8px badges, **10px** buttons/inputs, **12px** cards, **14px** dialogs.
- Shadows: `shadow-card`, `shadow-card-hover`, and `shadow-elevated` (popovers, drawers, modals).
- Motion: 150–250ms with `--ease-premium` (`cubic-bezier(0.16, 1, 0.3, 1)`); honours `prefers-reduced-motion`.
- Utilities: `animate-page-enter`, `animate-tab-enter`, `animate-bar-grow`, `skeleton-shimmer`, `card-interactive`.
- Icons: Lucide, 16px in controls, 18px in navigation/tiles.

## Theme

Light by default; Dark and System available. Preference persists in `localStorage` (`lsc-theme`) and is
applied before first paint by an inline script, so there is no flash.

## Charts

Single-series magnitude uses `--chart-1` (slate blue) and strategic highlights use `--chart-2` (orange).
Ten-way service-status distribution is a ranked bar list with smooth entrance animation.
Every chart has an accessible table equivalent and a zero-data empty state — never placeholder data.
