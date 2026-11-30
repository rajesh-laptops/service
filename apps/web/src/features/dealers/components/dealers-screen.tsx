"use client";

import type { ColumnDef } from "@tanstack/react-table";
import {
  ClipboardListIcon,
  EyeIcon,
  IndianRupeeIcon,
  InfoIcon,
  SearchXIcon,
  StoreIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { ACCOUNT_STATUSES, type AccountStatus } from "@lsc/constants";
import type { Dealer } from "@lsc/shared-types";
import { StatCard } from "@/components/dashboard/stat-card";
import {
  DataTable,
  DataTableColumnHeader,
  DataTableToolbar,
  FilterDropdown,
  SearchInput,
  useDataTable,
  type DataTableColumnMeta,
} from "@/components/data-table";
import { DetailDrawer, DetailList, DetailSection } from "@/components/dialogs/detail-drawer";
import { DemoToggle } from "@/components/feedback/demo-toggle";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { PhaseBadge } from "@/components/feedback/phase-badge";
import { AccountStatusBadge, ServiceStatusBadge } from "@/components/feedback/status-badge";
import { PageContainer } from "@/components/layouts/page-container";
import { PageHeader } from "@/components/layouts/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCreateAction } from "@/hooks/use-create-action";
import { useDataSource } from "@/hooks/use-data-source";
import { useAsyncResource } from "@/lib/data/use-async-resource";
import { useI18n } from "@/lib/i18n/provider";
import { formatCurrency, formatDate, formatPhone } from "@/lib/utils/format";
import { listDealers, listDealerSubmissions } from "../api/dealers-repository";
import { EMPTY_DEALER_FILTERS, filterDealers, type DealerFilters } from "../model/filters";
import { AddDealerSheet } from "./add-dealer-sheet";

const EMPTY: Dealer[] = [];

function DealerDrawer({ dealer, onClose }: { dealer: Dealer | null; onClose: () => void }) {
  const { t, locale } = useI18n();
  const source = useDataSource();
  const submissions = useAsyncResource(
    () => (dealer ? listDealerSubmissions(source, dealer.id) : Promise.resolve([])),
    [source, dealer?.id],
  );
  return (
    <DetailDrawer
      open={!!dealer}
      onOpenChange={(o) => !o && onClose()}
      title={dealer?.businessName ?? ""}
      description={dealer ? `${dealer.displayId} · ${t("dealers.profileTitle")}` : undefined}
      testId="dealer-details"
    >
      {dealer ? (
        <>
          <AccountStatusBadge status={dealer.status} />
          <div className="grid grid-cols-2 gap-3">
            <StatCard
              label={t("dealers.totalSubmissions")}
              value={dealer.totalSubmissions}
              icon={ClipboardListIcon}
              className="p-4"
            />
            <StatCard
              label={t("dealers.pendingSettlement")}
              value={
                <span className="text-xl">
                  {formatCurrency(dealer.pendingSettlementPaise, locale)}
                </span>
              }
              icon={IndianRupeeIcon}
              tone="amber"
              className="p-4"
            />
          </div>
          <p className="flex gap-2 text-xs text-muted-foreground">
            <InfoIcon className="size-3.5 shrink-0" aria-hidden="true" />{" "}
            {t("dealers.settlementPending")} <PhaseBadge phase={5} />
          </p>
          <DetailSection title={t("dealers.profileTitle")}>
            <DetailList
              items={[
                { label: t("dealers.columns.owner"), value: dealer.ownerName },
                { label: t("common.phone"), value: formatPhone(dealer.phone) },
                { label: t("common.email"), value: dealer.email ?? t("common.notSet") },
                { label: t("dealers.businessAddress"), value: `${dealer.address}, ${dealer.city}` },
              ]}
            />
          </DetailSection>
          <DetailSection title={t("dealers.recentSubmissions")}>
            {submissions.status !== "success" ? (
              <LoadingSkeleton rows={3} />
            ) : submissions.data.length === 0 ? (
              <EmptyState
                size="compact"
                icon={ClipboardListIcon}
                title={t("dealers.recentSubmissionsEmpty")}
              />
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {submissions.data.map((j) => (
                  <li
                    key={j.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs">{j.displayId}</p>
                      <p className="truncate text-muted-foreground">
                        {j.laptop.brand} {j.laptop.model} · {formatDate(j.registeredAt, locale)}
                      </p>
                    </div>
                    <ServiceStatusBadge status={j.status} />
                  </li>
                ))}
              </ul>
            )}
          </DetailSection>
        </>
      ) : null}
    </DetailDrawer>
  );
}

export function DealersScreen({ openCreate = false }: { openCreate?: boolean }) {
  const { t, locale } = useI18n();
  const source = useDataSource();
  const resource = useAsyncResource(() => listDealers(source), [source]);
  const [filters, setFilters] = useState<DealerFilters>(EMPTY_DEALER_FILTERS);
  const [selected, setSelected] = useState<Dealer | null>(null);
  const [createOpen, setCreateOpen] = useCreateAction(openCreate);

  const all = resource.status === "success" ? resource.data : EMPTY;
  const filtered = useMemo(() => filterDealers(all, filters), [all, filters]);
  const columns = useMemo<ColumnDef<Dealer, unknown>[]>(() => {
    const meta = (label: string, extra?: Partial<DataTableColumnMeta>): DataTableColumnMeta => ({
      label,
      ...extra,
    });
    return [
      {
        id: "business",
        accessorKey: "businessName",
        enableHiding: false,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t("dealers.columns.business")} />
        ),
        cell: ({ row }) => (
          <div>
            <p className="font-medium">{row.original.businessName}</p>
            <p className="text-xs text-muted-foreground">{row.original.displayId}</p>
          </div>
        ),
        meta: meta(t("dealers.columns.business")),
      },
      {
        id: "owner",
        accessorKey: "ownerName",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t("dealers.columns.owner")} />
        ),
        meta: meta(t("dealers.columns.owner")),
      },
      {
        id: "phone",
        accessorKey: "phone",
        enableSorting: false,
        header: t("dealers.columns.phone"),
        cell: ({ row }) => <span className="tabular-nums">{formatPhone(row.original.phone)}</span>,
        meta: meta(t("dealers.columns.phone")),
      },
      {
        id: "city",
        accessorKey: "city",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t("dealers.columns.city")} />
        ),
        meta: meta(t("dealers.columns.city")),
      },
      {
        id: "submissions",
        accessorKey: "totalSubmissions",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t("dealers.columns.submissions")} />
        ),
        cell: ({ row }) => <span className="tabular-nums">{row.original.totalSubmissions}</span>,
        meta: meta(t("dealers.columns.submissions")),
      },
      {
        id: "settlement",
        accessorKey: "pendingSettlementPaise",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t("dealers.columns.settlement")} />
        ),
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatCurrency(row.original.pendingSettlementPaise, locale)}
          </span>
        ),
        meta: meta(t("dealers.columns.settlement")),
      },
      {
        id: "status",
        accessorKey: "status",
        header: t("dealers.columns.status"),
        enableSorting: false,
        cell: ({ row }) => <AccountStatusBadge status={row.original.status} />,
        meta: meta(t("dealers.columns.status")),
      },
      {
        id: "actions",
        enableHiding: false,
        enableSorting: false,
        header: () => <span className="sr-only">{t("common.actions")}</span>,
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`${t("common.viewDetails")}: ${row.original.businessName}`}
            onClick={(e) => {
              e.stopPropagation();
              setSelected(row.original);
            }}
          >
            <EyeIcon />
          </Button>
        ),
        meta: meta(t("common.actions"), { cellClassName: "w-12 text-right" }),
      },
    ];
  }, [t, locale]);
  const table = useDataTable({
    data: filtered,
    columns,
    initialSorting: [{ id: "business", desc: false }],
    getRowId: (r) => r.id,
  });

  return (
    <PageContainer>
      <PageHeader
        title={t("dealers.title")}
        description={t("dealers.description")}
        actions={
          <>
            <DemoToggle />
            <Button onClick={() => setCreateOpen(true)} data-testid="add-dealer">
              <StoreIcon /> {t("dealers.addDealer")}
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
              isFiltered={!!filters.query || filters.statuses.length > 0}
              onReset={() => setFilters(EMPTY_DEALER_FILTERS)}
            >
              <SearchInput
                value={filters.query}
                onValueChange={(query) => setFilters((f) => ({ ...f, query }))}
                placeholder={t("dealers.searchPlaceholder")}
                className="sm:max-w-sm"
                data-testid="dealers-search"
              />
              <FilterDropdown<AccountStatus>
                label={t("common.status")}
                options={ACCOUNT_STATUSES.map((s) => ({
                  value: s,
                  label: t(`status.account.${s}`),
                }))}
                selected={filters.statuses}
                onChange={(statuses) => setFilters((f) => ({ ...f, statuses }))}
              />
            </DataTableToolbar>
            <DataTable
              table={table}
              testId="dealers-table"
              caption={t("dealers.title")}
              loading={resource.status === "loading"}
              hasData={all.length > 0}
              onRowClick={setSelected}
              emptyState={
                <EmptyState
                  icon={StoreIcon}
                  title={t("dealers.emptyTitle")}
                  description={t("dealers.emptyDescription")}
                />
              }
              noResults={
                <EmptyState size="compact" icon={SearchXIcon} title={t("common.noResults")} />
              }
            />
          </>
        )}
      </Card>
      <DealerDrawer dealer={selected} onClose={() => setSelected(null)} />
      <AddDealerSheet open={createOpen} onOpenChange={setCreateOpen} />
    </PageContainer>
  );
}
