"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { EyeIcon } from "lucide-react";
import type { ServiceJob } from "@lsc/shared-types";
import { DataTableColumnHeader, type DataTableColumnMeta } from "@/components/data-table";
import { ServiceStatusBadge } from "@/components/feedback/status-badge";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/types";
import { formatDate, formatPhone } from "@/lib/utils/format";

export function buildServiceColumns(
  t: TFunction,
  locale: Locale,
  onView: (job: ServiceJob) => void,
): ColumnDef<ServiceJob, unknown>[] {
  const meta = (label: string, extra?: Partial<DataTableColumnMeta>): DataTableColumnMeta => ({
    label,
    ...extra,
  });
  return [
    {
      id: "displayId",
      accessorKey: "displayId",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t("services.columns.id")} />
      ),
      cell: ({ row }) => (
        <span className="font-mono text-[12.5px] font-medium">{row.original.displayId}</span>
      ),
      enableHiding: false,
      meta: meta(t("services.columns.id")),
    },
    {
      id: "customer",
      accessorKey: "customerName",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t("services.columns.customer")} />
      ),
      cell: ({ row }) => <span className="font-medium">{row.original.customerName}</span>,
      meta: meta(t("services.columns.customer")),
    },
    {
      id: "phone",
      accessorKey: "customerPhone",
      header: t("services.columns.phone"),
      enableSorting: false,
      cell: ({ row }) => (
        <span className="tabular-nums text-muted-foreground">
          {formatPhone(row.original.customerPhone)}
        </span>
      ),
      meta: meta(t("services.columns.phone")),
    },
    {
      id: "brand",
      accessorFn: (r) => r.laptop.brand,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t("services.columns.brand")} />
      ),
      meta: meta(t("services.columns.brand")),
    },
    {
      id: "model",
      accessorFn: (r) => r.laptop.model,
      header: t("services.columns.model"),
      enableSorting: false,
      meta: meta(t("services.columns.model")),
    },
    {
      id: "problem",
      accessorKey: "problem",
      header: t("services.columns.problem"),
      enableSorting: false,
      cell: ({ row }) => (
        <span className="block max-w-[220px] truncate" title={row.original.problem}>
          {row.original.problem}
        </span>
      ),
      meta: meta(t("services.columns.problem")),
    },
    {
      id: "status",
      accessorKey: "status",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t("services.columns.status")} />
      ),
      cell: ({ row }) => <ServiceStatusBadge status={row.original.status} />,
      meta: meta(t("services.columns.status")),
    },
    {
      id: "technician",
      accessorFn: (r) => r.assignedTechnicianName ?? "",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t("services.columns.technician")} />
      ),
      cell: ({ row }) =>
        row.original.assignedTechnicianName ?? (
          <span className="text-muted-foreground">{t("services.unassigned")}</span>
        ),
      meta: meta(t("services.columns.technician")),
    },
    {
      id: "registeredAt",
      accessorKey: "registeredAt",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t("services.columns.registeredAt")} />
      ),
      cell: ({ row }) => (
        <span className="tabular-nums">{formatDate(row.original.registeredAt, locale)}</span>
      ),
      meta: meta(t("services.columns.registeredAt")),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">{t("common.actions")}</span>,
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${t("common.viewDetails")} ${row.original.displayId}`}
          onClick={(e) => {
            e.stopPropagation();
            onView(row.original);
          }}
        >
          <EyeIcon />
        </Button>
      ),
      meta: meta(t("common.actions"), {
        cellClassName: "w-12 text-right",
        headerClassName: "w-12",
      }),
    },
  ];
}
