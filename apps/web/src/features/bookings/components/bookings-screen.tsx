"use client";

import type { ColumnDef } from "@tanstack/react-table";
import {
  CalendarDaysIcon,
  CalendarPlusIcon,
  CalendarCheck2Icon,
  CalendarClockIcon,
  CalendarXIcon,
  CheckCircle2Icon,
  EyeIcon,
  HourglassIcon,
  ListIcon,
  RepeatIcon,
  SearchXIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { BOOKING_STATUSES, type BookingStatus } from "@lsc/constants";
import type { Booking } from "@lsc/shared-types";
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
import { PhasePendingSheet } from "@/components/dialogs/phase-pending-sheet";
import { DemoToggle } from "@/components/feedback/demo-toggle";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { BookingStatusBadge } from "@/components/feedback/status-badge";
import { DateRangeFilter } from "@/components/forms/date-picker";
import { PageContainer } from "@/components/layouts/page-container";
import { PageHeader } from "@/components/layouts/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCreateAction } from "@/hooks/use-create-action";
import { useDataSource } from "@/hooks/use-data-source";
import { useAsyncResource } from "@/lib/data/use-async-resource";
import { useI18n } from "@/lib/i18n/provider";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/types";
import { formatDate, formatPhone, formatTime } from "@/lib/utils/format";
import { listBookings } from "../api/bookings-repository";
import {
  countByBookingStatus,
  EMPTY_BOOKING_FILTERS,
  filterBookings,
  type BookingFilters,
} from "../model/filters";
import { BookingCalendar } from "./booking-calendar";
import { BookingDetailsDrawer } from "./booking-details-drawer";

const EMPTY: Booking[] = [];
const SUMMARY_ICONS = {
  pending: HourglassIcon,
  confirmed: CalendarCheck2Icon,
  rescheduled: RepeatIcon,
  completed: CheckCircle2Icon,
  cancelled: CalendarXIcon,
} as const;
const SUMMARY_TONE = {
  pending: "amber",
  confirmed: "blue",
  rescheduled: "navy",
  completed: "green",
  cancelled: "navy",
} as const;

function buildColumns(
  t: TFunction,
  locale: Locale,
  onView: (b: Booking) => void,
): ColumnDef<Booking, unknown>[] {
  const meta = (label: string, extra?: Partial<DataTableColumnMeta>): DataTableColumnMeta => ({
    label,
    ...extra,
  });
  return [
    {
      id: "displayId",
      accessorKey: "displayId",
      enableHiding: false,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t("bookings.columns.id")} />
      ),
      cell: ({ row }) => (
        <span className="font-mono text-[12.5px] font-medium">{row.original.displayId}</span>
      ),
      meta: meta(t("bookings.columns.id")),
    },
    {
      id: "customer",
      accessorKey: "customerName",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t("bookings.columns.customer")} />
      ),
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.customerName}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatPhone(row.original.customerPhone)}
          </p>
        </div>
      ),
      meta: meta(t("bookings.columns.customer")),
    },
    {
      id: "laptop",
      accessorFn: (r) => `${r.laptopBrand} ${r.laptopModel ?? ""}`,
      header: t("bookings.columns.laptop"),
      enableSorting: false,
      meta: meta(t("bookings.columns.laptop")),
    },
    {
      id: "issue",
      accessorKey: "issueSummary",
      header: t("bookings.columns.issue"),
      enableSorting: false,
      cell: ({ row }) => (
        <span className="block max-w-[200px] truncate">{row.original.issueSummary}</span>
      ),
      meta: meta(t("bookings.columns.issue")),
    },
    {
      id: "appointmentAt",
      accessorKey: "appointmentAt",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t("bookings.columns.appointment")} />
      ),
      cell: ({ row }) => (
        <div className="tabular-nums">
          <p>{formatDate(row.original.appointmentAt, locale)}</p>
          <p className="text-xs text-muted-foreground">
            {formatTime(row.original.appointmentAt, locale)}
          </p>
        </div>
      ),
      meta: meta(t("bookings.columns.appointment")),
    },
    {
      id: "channel",
      accessorKey: "channel",
      header: t("bookings.columns.channel"),
      enableSorting: false,
      cell: ({ row }) => t(`bookings.channels.${row.original.channel}`),
      meta: meta(t("bookings.columns.channel")),
    },
    {
      id: "status",
      accessorKey: "status",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t("bookings.columns.status")} />
      ),
      cell: ({ row }) => <BookingStatusBadge status={row.original.status} />,
      meta: meta(t("bookings.columns.status")),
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
          aria-label={`${t("common.viewDetails")} ${row.original.displayId}`}
          onClick={(e) => {
            e.stopPropagation();
            onView(row.original);
          }}
        >
          <EyeIcon />
        </Button>
      ),
      meta: meta(t("common.actions"), { cellClassName: "w-12 text-right" }),
    },
  ];
}

export function BookingsScreen({ openCreate = false }: { openCreate?: boolean }) {
  const { t, locale } = useI18n();
  const source = useDataSource();
  const resource = useAsyncResource(() => listBookings(source), [source]);
  const [filters, setFilters] = useState<BookingFilters>(EMPTY_BOOKING_FILTERS);
  const [view, setView] = useState<"list" | "calendar">("list");
  const [selected, setSelected] = useState<Booking | null>(null);
  const [createOpen, setCreateOpen] = useCreateAction(openCreate);

  const all = resource.status === "success" ? resource.data : EMPTY;
  const filtered = useMemo(() => filterBookings(all, filters), [all, filters]);
  const counts = useMemo(() => countByBookingStatus(all), [all]);
  const columns = useMemo(() => buildColumns(t, locale, setSelected), [t, locale]);
  const table = useDataTable({
    data: filtered,
    columns,
    initialSorting: [{ id: "appointmentAt", desc: true }],
    getRowId: (r) => r.id,
  });
  const isFiltered =
    filters.query !== "" || filters.statuses.length > 0 || !!filters.from || !!filters.to;

  return (
    <PageContainer>
      <PageHeader
        title={t("bookings.title")}
        description={t("bookings.description")}
        actions={
          <>
            <DemoToggle />
            <Button onClick={() => setCreateOpen(true)} data-testid="create-booking">
              <CalendarPlusIcon /> {t("bookings.createBooking")}
            </Button>
          </>
        }
      />

      <section
        aria-label={t("bookings.summary.total")}
        className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"
      >
        {resource.status === "loading" ? (
          <LoadingSkeleton
            variant="cards"
            rows={6}
            className="col-span-full [&>div]:grid-cols-2 [&>div]:md:grid-cols-3 [&>div]:xl:grid-cols-6 [&_div]:h-24"
          />
        ) : (
          <>
            <StatCard
              label={t("bookings.summary.total")}
              value={all.length}
              icon={CalendarClockIcon}
              tone="blue"
              className="p-4"
            />
            {BOOKING_STATUSES.map((s) => (
              <StatCard
                key={s}
                label={t(`status.booking.${s}`)}
                value={counts[s]}
                icon={SUMMARY_ICONS[s]}
                tone={SUMMARY_TONE[s]}
                className="p-4"
              />
            ))}
          </>
        )}
      </section>

      <Card className="overflow-hidden">
        {resource.status === "error" ? (
          <ErrorState onRetry={resource.reload} />
        ) : (
          <>
            <DataTableToolbar
              table={view === "list" ? table : undefined}
              isFiltered={isFiltered}
              onReset={() => setFilters(EMPTY_BOOKING_FILTERS)}
              actions={
                <Tabs value={view} onValueChange={(v) => setView(v as "list" | "calendar")}>
                  <TabsList aria-label={t("common.details")}>
                    <TabsTrigger value="list" data-testid="view-list">
                      <ListIcon /> {t("common.list")}
                    </TabsTrigger>
                    <TabsTrigger value="calendar" data-testid="view-calendar">
                      <CalendarDaysIcon /> {t("common.calendar")}
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              }
            >
              <SearchInput
                value={filters.query}
                onValueChange={(query) => setFilters((f) => ({ ...f, query }))}
                placeholder={t("bookings.searchPlaceholder")}
                data-testid="bookings-search"
              />
              <FilterDropdown<BookingStatus>
                label={t("common.status")}
                options={BOOKING_STATUSES.map((s) => ({
                  value: s,
                  label: t(`status.booking.${s}`),
                }))}
                selected={filters.statuses}
                onChange={(statuses) => setFilters((f) => ({ ...f, statuses }))}
                testId="bookings-status-filter"
              />
              <DateRangeFilter
                from={filters.from}
                to={filters.to}
                onChange={(r) => setFilters((f) => ({ ...f, ...r }))}
              />
            </DataTableToolbar>
            {resource.status === "success" && all.length === 0 ? (
              <EmptyState
                icon={CalendarCheck2Icon}
                title={t("bookings.emptyTitle")}
                description={t("bookings.emptyDescription")}
              />
            ) : view === "list" ? (
              <DataTable
                table={table}
                testId="bookings-table"
                caption={t("bookings.title")}
                loading={resource.status === "loading"}
                hasData={all.length > 0}
                onRowClick={setSelected}
                emptyState={null}
                noResults={
                  <EmptyState size="compact" icon={SearchXIcon} title={t("common.noResults")} />
                }
              />
            ) : (
              <BookingCalendar bookings={filtered} onSelect={setSelected} />
            )}
          </>
        )}
      </Card>
      <BookingDetailsDrawer booking={selected} onClose={() => setSelected(null)} />
      <PhasePendingSheet
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t("bookings.createTitle")}
        description={t("bookings.createDescription")}
        phase={3}
      />
    </PageContainer>
  );
}
