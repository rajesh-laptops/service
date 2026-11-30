# Design system

Source of truth: [`apps/web/src/app/globals.css`](../../apps/web/src/app/globals.css) (Tailwind v4 `@theme` tokens).

## Color tokens (light / dark)

| Token              | Light     | Dark      | Use                                       |
| ------------------ | --------- | --------- | ----------------------------------------- |
| `navy` / `sidebar` | `#101828` | `#080d18` | Sidebar, tooltips                         |
| `primary`          | `#2563EB` | `#3B82F6` | Primary actions, active state, focus ring |
| `success`          | `#16A34A` | `#22C55E` | Positive status                           |
| `warning`          | `#D97706` | `#F59E0B` | Attention status                          |
| `destructive`      | `#DC2626` | `#EF4444` | Errors, destructive actions               |
| `background`       | `#F8FAFC` | `#0B1220` | Page                                      |
| `card`             | `#FFFFFF` | `#111A2C` | Surfaces                                  |
| `foreground`       | `#101828` | `#E2E8F0` | Primary text                              |
| `muted-foreground` | `#64748B` | `#94A3B8` | Secondary text                            |
| `border`           | `#E2E8F0` | `#1F2A3D` | Borders                                   |

Soft variants (`*-soft`, `*-soft-foreground`) are used for badges and icon tiles. Status is never
conveyed by color alone — every badge carries a text label.

## Typography

Inter Variable (self-hosted via Fontsource) with Noto Sans Telugu and Noto Sans Devanagari fallbacks for
correct Indic shaping. `:lang(te)` / `:lang(hi)` increase line height for matras and conjuncts.
Scale: 11px section labels, 13px dense UI, 14px body, 15px card titles, 20–24px page titles.

## Shape, depth, motion

- Radius: 8px badges, **10px** buttons/inputs, **12px** cards, **14px** dialogs.
- Shadows: `shadow-card` (subtle) and `shadow-elevated` (popovers, drawers).
- Motion: 150–300ms; honours `prefers-reduced-motion`.
- Icons: Lucide, 16px in controls, 18px in navigation/tiles.

## Theme

Light by default; Dark and System available. Preference persists in `localStorage` (`lsc-theme`) and is
applied before first paint by an inline script, so there is no flash.

## Components

`components/ui` — shadcn-style primitives on Radix (button, card, badge, input, select, dropdown-menu,
tooltip, dialog, sheet, alert-dialog, popover, tabs, switch, checkbox, avatar, table, skeleton, separator).

Composed components: AppShell, AppSidebar, AppTopbar, MobileNavigation, PageContainer, PageHeader,
Breadcrumbs · StatCard, ChartCard, ActivityFeed, QuickActionCard · DataTable, DataTableToolbar,
SearchInput, FilterDropdown, Pagination, ColumnVisibilityMenu · FormField, TextInput, SelectInput,
DatePicker/DateRangeFilter, PhoneInput, FormError, FormSheet · EmptyState, ErrorState, LoadingSkeleton,
ToastProvider, ConfirmDialog, StatusBadge, PhaseBadge, ComingSoon, DemoBanner · ConnectionStatus,
WhatsAppOverviewCard, MessageStatusBadge, TemplateCard · LanguageSwitcher, ThemeSwitcher.

## Charts

Single-series magnitude uses one hue (`--chart-1`) with no legend (the title names the series).
Ten-way service-status distribution is a ranked bar list in one hue rather than a 10-color donut.
Every chart has an accessible table equivalent and a zero-data empty state — never placeholder data.
