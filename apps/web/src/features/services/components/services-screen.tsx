"use client";

import { ClipboardListIcon, LaptopIcon, SearchXIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { SERVICE_JOB_STATUSES, type ServiceJobStatus } from "@lsc/constants";
import type { ServiceJob } from "@lsc/shared-types";
import {
  DataTable,
  DataTableToolbar,
  FilterDropdown,
  SearchInput,
  useDataTable,
} from "@/components/data-table";
import { PhasePendingSheet } from "@/components/dialogs/phase-pending-sheet";
import { DemoToggle } from "@/components/feedback/demo-toggle";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { DateRangeFilter } from "@/components/forms/date-picker";
import { PageContainer } from "@/components/layouts/page-container";
import { PageHeader } from "@/components/layouts/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCreateAction } from "@/hooks/use-create-action";
import { useDataSource } from "@/hooks/use-data-source";
import { useAsyncResource } from "@/lib/data/use-async-resource";
import { useI18n } from "@/lib/i18n/provider";
import { listServiceJobs } from "../api/service-jobs-repository";
import {
  EMPTY_SERVICE_FILTERS,
  filterServiceJobs,
  isServiceFilterActive,
  type ServiceJobFilters,
} from "../model/filters";
import { buildServiceColumns } from "./service-columns";
import { ServiceDetailsDrawer } from "./service-details-drawer";

const EMPTY: ServiceJob[] = [];

export function ServicesScreen({ openCreate = false }: { openCreate?: boolean }) {
  const { t, locale } = useI18n();
  const source = useDataSource();
  const resource = useAsyncResource(() => listServiceJobs(source), [source]);
  const [filters, setFilters] = useState<ServiceJobFilters>(EMPTY_SERVICE_FILTERS);
  const [selected, setSelected] = useState<ServiceJob | null>(null);
  const [createOpen, setCreateOpen] = useCreateAction(openCreate);

  const all = resource.status === "success" ? resource.data : EMPTY;
  const filtered = useMemo(() => filterServiceJobs(all, filters), [all, filters]);
  const columns = useMemo(() => buildServiceColumns(t, locale, setSelected), [t, locale]);
  const table = useDataTable({
    data: filtered,
    columns,
    initialSorting: [{ id: "registeredAt", desc: true }],
    initialVisibility: { model: true },
    getRowId: (r) => r.id,
  });

  const statusOptions = SERVICE_JOB_STATUSES.map((s) => ({
    value: s,
    label: t(`status.service.${s}`),
  }));

  return (
    <PageContainer>
      <PageHeader
        title={t("services.title")}
        description={t("services.description")}
        actions={
          <>
            <DemoToggle />
            <Button onClick={() => setCreateOpen(true)} data-testid="register-laptop">
              <LaptopIcon /> {t("services.registerLaptop")}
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
              isFiltered={isServiceFilterActive(filters)}
              onReset={() => setFilters(EMPTY_SERVICE_FILTERS)}
            >
              <SearchInput
                value={filters.query}
                onValueChange={(query) => setFilters((f) => ({ ...f, query }))}
                placeholder={t("services.searchPlaceholder")}
                className="sm:max-w-sm"
                data-testid="services-search"
              />
              <FilterDropdown<ServiceJobStatus>
                label={t("common.status")}
                options={statusOptions}
                selected={filters.statuses}
                onChange={(statuses) => setFilters((f) => ({ ...f, statuses }))}
                testId="services-status-filter"
              />
              <DateRangeFilter
                from={filters.from}
                to={filters.to}
                onChange={(r) => setFilters((f) => ({ ...f, ...r }))}
              />
            </DataTableToolbar>
            <DataTable
              table={table}
              testId="services-table"
              caption={t("services.title")}
              loading={resource.status === "loading"}
              hasData={all.length > 0}
              onRowClick={setSelected}
              emptyState={
                <EmptyState
                  icon={ClipboardListIcon}
                  title={t("services.emptyTitle")}
                  description={t("services.emptyDescription")}
                />
              }
              noResults={
                <EmptyState size="compact" icon={SearchXIcon} title={t("common.noResults")} />
              }
            />
          </>
        )}
      </Card>
      <ServiceDetailsDrawer job={selected} onClose={() => setSelected(null)} />
      <PhasePendingSheet
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t("services.registerTitle")}
        description={t("services.registerDescription")}
        phase={3}
      />
    </PageContainer>
  );
}
