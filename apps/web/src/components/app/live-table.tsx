"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { DownloadIcon, SearchXIcon, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DataTable, DataTableColumnHeader, DataTableToolbar, FilterDropdown, SearchInput, useDataTable, type DataTableColumnMeta } from "@/components/data-table";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { LiveState } from "@/lib/data/firestore-hooks";
import { useAuth } from "@/features/auth/auth-provider";
import { useTranslation } from "@/lib/i18n/provider";
import { downloadCsv } from "@/lib/utils/csv";

export interface LiveColumn<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Value used for sorting and CSV export. */
  value?: (row: T) => string | number | null | undefined;
  sortable?: boolean;
  className?: string;
}

export interface LiveTableProps<T extends { id: string }> {
  state: LiveState<T[]>;
  columns: LiveColumn<T>[];
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  statusFilter?: { label: string; options: { value: string; label: string }[]; get: (row: T) => string };
  onRowClick?: (row: T) => void;
  empty: { icon: LucideIcon; title: string; description?: string; action?: ReactNode };
  actions?: ReactNode;
  csvName?: string;
  initialSort?: { id: string; desc: boolean };
  testId?: string;
}

/** Real-time table: Firestore listener → search/filter → sort → paginate, with CSV export. */
export function LiveTable<T extends { id: string }>({ state, columns, searchText, searchPlaceholder, statusFilter, onRowClick, empty, actions, csvName, initialSort, testId }: LiveTableProps<T>) {
  const t = useTranslation();
  const [query, setQuery] = useState("");
  // Debounced so typing stays smooth on big lists; results still come from the live data.
  const [debouncedQuery, setDebouncedQuery] = useState("");
  useEffect(() => {
    const h = setTimeout(() => setDebouncedQuery(query), 150);
    return () => clearTimeout(h);
  }, [query]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const { profile } = useAuth();
  const all = useMemo(() => state.data ?? [], [state.data]);
  // Keep screens simple: search/filter only appear once a list is long enough to need them,
  // filters only offer statuses that actually exist in the data, and CSV export is admin-only.
  const isFiltered = !!query || statuses.length > 0;
  const showControls = all.length >= 8 || isFiltered;
  // Search is always offered on lists that support it (find a laptop by name, IDs, customer or phone).
  const showSearch = !!searchText && (all.length > 0 || isFiltered);
  const filterOptions = useMemo(() => {
    if (!statusFilter) return [];
    const present = new Set(all.map((r) => statusFilter.get(r)));
    return statusFilter.options.filter((o) => present.has(o.value));
  }, [all, statusFilter]);
  const showCsv = !!csvName && profile?.role === "admin" && all.length > 0;
  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    // Phone search ignores spaces/+91; every word must match somewhere (e.g. "dell 98765").
    const words = q.split(/\s+/).filter(Boolean).map((w) => w.replace(/^\+?91(?=\d{10}$)/, ""));
    return all.filter((r) => {
      if (statuses.length && statusFilter && !statuses.includes(statusFilter.get(r))) return false;
      if (!words.length || !searchText) return true;
      const hay = searchText(r).toLowerCase();
      const digits = hay.replace(/\D+/g, " ");
      return words.every((w) => hay.includes(w) || (/^\d+$/.test(w) && digits.replace(/ /g, "").includes(w)));
    });
  }, [all, debouncedQuery, statuses, statusFilter, searchText]);

  const defs = useMemo<ColumnDef<T, unknown>[]>(
    () =>
      columns.map((c) => ({
        id: c.id,
        accessorFn: (r: T) => (c.value ? c.value(r) : ""),
        header: c.sortable && c.value ? ({ column }) => <DataTableColumnHeader column={column} title={c.header} /> : () => c.header,
        cell: ({ row }) => c.cell(row.original),
        enableSorting: !!(c.sortable && c.value),
        meta: { label: c.header, cellClassName: c.className } satisfies DataTableColumnMeta,
      })),
    [columns],
  );
  const table = useDataTable({ data: filtered, columns: defs, initialSorting: initialSort ? [initialSort] : [], getRowId: (r) => r.id });

  if (state.status === "error") {
    return (
      <Card>
        <ErrorState description={t("errors.loadFailed")} />
      </Card>
    );
  }
  const exportCsv = () =>
    downloadCsv(
      csvName ?? "export",
      columns.filter((c) => c.value).map((c) => c.header),
      table.getSortedRowModel().rows.map((r) => columns.filter((c) => c.value).map((c) => c.value!(r.original) ?? "")),
    );
  return (
    <Card className="overflow-hidden" data-testid={testId}>
      {showControls || showSearch || actions || showCsv ? (
        <DataTableToolbar
          table={table}
          isFiltered={isFiltered}
          onReset={() => {
            setQuery("");
            setStatuses([]);
          }}
          actions={
            <>
              {actions}
              {showCsv ? (
                <Button variant="outline" size="sm" className="hidden h-9 sm:inline-flex" onClick={exportCsv} disabled={!filtered.length}>
                  <DownloadIcon /> {t("common.exportCsv")}
                </Button>
              ) : null}
            </>
          }
        >
          {showSearch ? <SearchInput value={query} onValueChange={setQuery} placeholder={searchPlaceholder ?? t("common.search")} className="sm:max-w-sm" data-testid="table-search" /> : null}
          {statusFilter && showControls && filterOptions.length > 1 ? <FilterDropdown label={statusFilter.label} options={filterOptions} selected={statuses} onChange={setStatuses} testId="status-filter" /> : null}
        </DataTableToolbar>
      ) : null}
      <DataTable
        table={table}
        loading={state.status === "loading"}
        hasData={all.length > 0}
        onRowClick={onRowClick}
        emptyState={<EmptyState icon={empty.icon} title={empty.title} description={empty.description} action={empty.action} />}
        noResults={<EmptyState size="compact" icon={SearchXIcon} title={t("common.noResults")} />}
      />
    </Card>
  );
}
