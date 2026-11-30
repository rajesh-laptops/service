"use client";

import type { Table } from "@tanstack/react-table";
import { XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/provider";
import { ColumnVisibilityMenu } from "./column-visibility";

export interface DataTableToolbarProps<TData> {
  table?: Table<TData>;
  /** Search input, filter dropdowns, date filters… */
  children: ReactNode;
  isFiltered?: boolean;
  onReset?: () => void;
  actions?: ReactNode;
}

export function DataTableToolbar<TData>({
  table,
  children,
  isFiltered,
  onReset,
  actions,
}: DataTableToolbarProps<TData>) {
  const t = useTranslation();
  return (
    <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-1 flex-wrap items-center gap-2">
        {children}
        {isFiltered && onReset ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-9"
            onClick={onReset}
            data-testid="clear-filters"
          >
            {t("common.clearFilters")}
            <XIcon />
          </Button>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        {actions}
        {table ? <ColumnVisibilityMenu table={table} /> : null}
      </div>
    </div>
  );
}
