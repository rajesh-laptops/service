"use client";

import type { Column } from "@tanstack/react-table";
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from "lucide-react";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export function DataTableColumnHeader<TData, TValue>({
  column,
  title,
  className,
}: {
  column: Column<TData, TValue>;
  title: string;
  className?: string;
}) {
  const t = useTranslation();
  if (!column.getCanSort()) return <span className={className}>{title}</span>;
  const sorted = column.getIsSorted();
  return (
    <button
      type="button"
      onClick={column.getToggleSortingHandler()}
      aria-label={t("common.sortBy", { column: title })}
      className={cn(
        "-ml-2 inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        sorted && "text-foreground",
        className,
      )}
    >
      {title}
      {sorted === "asc" ? (
        <ArrowUpIcon className="size-3.5" aria-hidden="true" />
      ) : sorted === "desc" ? (
        <ArrowDownIcon className="size-3.5" aria-hidden="true" />
      ) : (
        <ChevronsUpDownIcon className="size-3.5 opacity-50" aria-hidden="true" />
      )}
    </button>
  );
}
