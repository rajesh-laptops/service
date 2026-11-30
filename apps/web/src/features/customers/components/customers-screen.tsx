"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { ChevronRightIcon, SearchXIcon, UserIcon, UserPlusIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { Customer } from "@lsc/shared-types";
import {
  DataTable,
  DataTableColumnHeader,
  DataTableToolbar,
  SearchInput,
  useDataTable,
  type DataTableColumnMeta,
} from "@/components/data-table";
import { DemoToggle } from "@/components/feedback/demo-toggle";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageContainer } from "@/components/layouts/page-container";
import { PageHeader } from "@/components/layouts/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCreateAction } from "@/hooks/use-create-action";
import { useDataSource } from "@/hooks/use-data-source";
import { useAsyncResource } from "@/lib/data/use-async-resource";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";
import { formatDate, formatPhone } from "@/lib/utils/format";
import { listCustomers } from "../api/customers-repository";
import { EMPTY_CUSTOMER_FILTERS, filterCustomers, type CustomerFilters } from "../model/filters";
import { AddCustomerSheet } from "./add-customer-sheet";

const EMPTY: Customer[] = [];

export function CustomersScreen({ openCreate = false }: { openCreate?: boolean }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const source = useDataSource();
  const resource = useAsyncResource(() => listCustomers(source), [source]);
  const [filters, setFilters] = useState<CustomerFilters>(EMPTY_CUSTOMER_FILTERS);
  const [createOpen, setCreateOpen] = useCreateAction(openCreate);

  const all = resource.status === "success" ? resource.data : EMPTY;
  const filtered = useMemo(() => filterCustomers(all, filters), [all, filters]);

  const columns = useMemo<ColumnDef<Customer, unknown>[]>(() => {
    const meta = (label: string, extra?: Partial<DataTableColumnMeta>): DataTableColumnMeta => ({
      label,
      ...extra,
    });
    return [
      {
        id: "name",
        accessorKey: "name",
        enableHiding: false,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t("customers.columns.name")} />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <Avatar name={row.original.name} />
            <div>
              <p className="font-medium">{row.original.name}</p>
              <p className="text-xs text-muted-foreground">{row.original.displayId}</p>
            </div>
          </div>
        ),
        meta: meta(t("customers.columns.name")),
      },
      {
        id: "phone",
        accessorKey: "phone",
        enableSorting: false,
        header: t("customers.columns.phone"),
        cell: ({ row }) => <span className="tabular-nums">{formatPhone(row.original.phone)}</span>,
        meta: meta(t("customers.columns.phone")),
      },
      {
        id: "email",
        accessorKey: "email",
        enableSorting: false,
        header: t("common.email"),
        cell: ({ row }) => row.original.email ?? <span className="text-muted-foreground">—</span>,
        meta: meta(t("common.email")),
      },
      {
        id: "language",
        accessorKey: "preferredLocale",
        header: t("customers.columns.language"),
        enableSorting: false,
        cell: ({ row }) => (
          <Badge tone="outline">{LOCALE_NATIVE_NAMES[row.original.preferredLocale]}</Badge>
        ),
        meta: meta(t("customers.columns.language")),
      },
      {
        id: "services",
        accessorKey: "totalServices",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t("customers.columns.services")} />
        ),
        cell: ({ row }) => <span className="tabular-nums">{row.original.totalServices}</span>,
        meta: meta(t("customers.columns.services")),
      },
      {
        id: "lastService",
        accessorFn: (r) => r.lastServiceAt ?? "",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t("customers.columns.lastService")} />
        ),
        cell: ({ row }) =>
          row.original.lastServiceAt ? (
            formatDate(row.original.lastServiceAt, locale)
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
        meta: meta(t("customers.columns.lastService")),
      },
      {
        id: "actions",
        enableHiding: false,
        enableSorting: false,
        header: () => <span className="sr-only">{t("common.actions")}</span>,
        cell: ({ row }) => (
          <Button
            asChild
            variant="ghost"
            size="icon-sm"
            aria-label={`${t("customers.viewProfile")}: ${row.original.name}`}
            onClick={(e) => e.stopPropagation()}
          >
            <Link href={`/admin/customers/${row.original.id}`}>
              <ChevronRightIcon />
            </Link>
          </Button>
        ),
        meta: meta(t("common.actions"), { cellClassName: "w-12 text-right" }),
      },
    ];
  }, [t, locale]);

  const table = useDataTable({
    data: filtered,
    columns,
    initialSorting: [{ id: "name", desc: false }],
    getRowId: (r) => r.id,
  });

  return (
    <PageContainer>
      <PageHeader
        title={t("customers.title")}
        description={t("customers.description")}
        actions={
          <>
            <DemoToggle />
            <Button onClick={() => setCreateOpen(true)} data-testid="add-customer">
              <UserPlusIcon /> {t("customers.addCustomer")}
            </Button>
          </>
        }
      />
      <Card className="overflow-hidden">
        {resource.status === "error" ? (
          <ErrorState onRetry={resource.reload} />
        ) : (
          <>
            <DataTableToolbar
              table={table}
              isFiltered={!!filters.name || !!filters.mobile}
              onReset={() => setFilters(EMPTY_CUSTOMER_FILTERS)}
            >
              <SearchInput
                value={filters.name}
                onValueChange={(name) => setFilters((f) => ({ ...f, name }))}
                placeholder={t("customers.nameFilter")}
                data-testid="customers-name-filter"
              />
              <SearchInput
                value={filters.mobile}
                onValueChange={(mobile) => setFilters((f) => ({ ...f, mobile }))}
                placeholder={t("customers.mobileFilter")}
                inputMode="numeric"
                data-testid="customers-mobile-filter"
                className="sm:max-w-[220px]"
              />
            </DataTableToolbar>
            <DataTable
              table={table}
              testId="customers-table"
              caption={t("customers.title")}
              loading={resource.status === "loading"}
              hasData={all.length > 0}
              onRowClick={(c) => router.push(`/admin/customers/${c.id}`)}
              emptyState={
                <EmptyState
                  icon={UsersIcon}
                  title={t("customers.emptyTitle")}
                  description={t("customers.emptyDescription")}
                />
              }
              noResults={
                <EmptyState size="compact" icon={SearchXIcon} title={t("common.noResults")} />
              }
            />
          </>
        )}
      </Card>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <UserIcon className="size-3.5" aria-hidden="true" /> {t("customers.privacyNote")}
      </p>
      <AddCustomerSheet open={createOpen} onOpenChange={setCreateOpen} />
    </PageContainer>
  );
}
