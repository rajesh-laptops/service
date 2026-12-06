"use client";

import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type Table as TanstackTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { DEFAULT_PAGE_SIZE } from "@lsc/constants";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { Pagination } from "./pagination";
import type { DataTableColumnMeta } from "./types";

export interface UseDataTableOptions<TData> {
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  initialSorting?: SortingState;
  initialVisibility?: VisibilityState;
  pageSize?: number;
  getRowId?: (row: TData) => string;
}

/**
 * Client-side sorting + pagination + column visibility. Filtering is done by feature code before
 * data is passed in. `data` must be referentially stable (memoize it), otherwise every render
 * counts as a data change and pagination resets to the first page.
 */
export function useDataTable<TData>({
  data,
  columns,
  initialSorting = [],
  initialVisibility = {},
  pageSize = DEFAULT_PAGE_SIZE,
  getRowId,
}: UseDataTableOptions<TData>) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(initialVisibility);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize });

  // TanStack Table returns non-memoizable functions; the React Compiler lint rule is not applicable.
  // eslint-disable-next-line react-hooks/incompatible-library
  return useReactTable({
    data,
    columns,
    state: { sorting, columnVisibility, pagination },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    // Predictable ascending-first sorting for every column type (TanStack defaults numbers to desc-first).
    sortDescFirst: false,
    // Jump back to page 1 when the (memoized) data set changes, e.g. after filtering.
    autoResetPageIndex: true,
    getRowId,
  });
}

export interface DataTableProps<TData> {
  table: TanstackTable<TData>;
  onRowClick?: (row: TData) => void;
  /** Rendered instead of the table body when there is no data at all. */
  emptyState: ReactNode;
  /** Rendered when filters exclude every row. */
  noResults?: ReactNode;
  hasData: boolean;
  loading?: boolean;
  caption?: string;
  testId?: string;
}

export function DataTable<TData>({
  table,
  onRowClick,
  emptyState,
  noResults,
  hasData,
  loading,
  caption,
  testId,
}: DataTableProps<TData>) {
  const phone = useMediaQuery("(max-width: 767px)");
  if (loading) return <LoadingSkeleton variant="table" className="p-4" />;
  if (!hasData) return <>{emptyState}</>;
  const rows = table.getRowModel().rows;

  // Phones: each row becomes a card (first column is the heading, the rest are label/value lines),
  // so nothing scrolls sideways.
  if (phone) {
    return (
      <div data-testid={testId}>
        {rows.length === 0 ? (
          noResults
        ) : (
          <ul className="stagger-children divide-y divide-border">
            {rows.map((row) => {
              const [first, ...rest] = row.getVisibleCells();
              return (
                <li key={row.id}>
                  <div
                    {...(onRowClick
                      ? {
                          role: "button",
                          tabIndex: 0,
                          onClick: () => onRowClick(row.original),
                          onKeyDown: (e: KeyboardEvent) => {
                            if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                              e.preventDefault();
                              onRowClick(row.original);
                            }
                          },
                        }
                      : {})}
                    data-testid="data-card"
                    className={cn("block w-full px-4 py-3.5 text-left", onRowClick && "cursor-pointer transition-colors active:bg-muted/60")}
                  >
                    {first ? <div className="mb-2 text-sm font-semibold">{flexRender(first.column.columnDef.cell, first.getContext())}</div> : null}
                    <dl className="grid grid-cols-[minmax(0,40%)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px]">
                      {rest.map((cell) => {
                        const meta = cell.column.columnDef.meta as DataTableColumnMeta | undefined;
                        return (
                          <div key={cell.id} className="contents">
                            <dt className="truncate text-muted-foreground">{meta?.label ?? cell.column.id}</dt>
                            <dd className="min-w-0 break-words">{flexRender(cell.column.columnDef.cell, cell.getContext())}</dd>
                          </div>
                        );
                      })}
                    </dl>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Pagination table={table} />
      </div>
    );
  }

  return (
    <div data-testid={testId}>
      <Table>
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id} className="hover:bg-transparent">
              {group.headers.map((header) => {
                const meta = header.column.columnDef.meta as DataTableColumnMeta | undefined;
                const sorted = header.column.getIsSorted();
                return (
                  <TableHead
                    key={header.id}
                    className={meta?.headerClassName}
                    aria-sort={
                      sorted === "asc"
                        ? "ascending"
                        : sorted === "desc"
                          ? "descending"
                          : header.column.getCanSort()
                            ? "none"
                            : undefined
                    }
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={table.getVisibleLeafColumns().length} className="p-0">
                {noResults}
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => (
              <TableRow
                key={row.id}
                data-testid="data-row"
                tabIndex={onRowClick ? 0 : undefined}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onRowClick(row.original);
                        }
                      }
                    : undefined
                }
                className={cn(
                  onRowClick &&
                    "cursor-pointer focus-visible:bg-primary-soft/45 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                )}
              >
                {row.getVisibleCells().map((cell) => {
                  const meta = cell.column.columnDef.meta as DataTableColumnMeta | undefined;
                  return (
                    <TableCell key={cell.id} className={meta?.cellClassName}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      <Pagination table={table} />
    </div>
  );
}
