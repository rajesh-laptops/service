"use client";

import {
  BriefcaseIcon,
  KeyRoundIcon,
  LockIcon,
  MailIcon,
  PhoneIcon,
  SearchXIcon,
  UserCogIcon,
  UserPlusIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { ACCOUNT_STATUSES, STAFF_ROLES, type AccountStatus, type StaffRole } from "@lsc/constants";
import type { StaffMember } from "@lsc/shared-types";
import { FilterDropdown, SearchInput } from "@/components/data-table";
import { DetailDrawer, DetailList, DetailSection } from "@/components/dialogs/detail-drawer";
import { DemoToggle } from "@/components/feedback/demo-toggle";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { PhaseBadge } from "@/components/feedback/phase-badge";
import { AccountStatusBadge } from "@/components/feedback/status-badge";
import { PageContainer } from "@/components/layouts/page-container";
import { PageHeader } from "@/components/layouts/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCreateAction } from "@/hooks/use-create-action";
import { useDataSource } from "@/hooks/use-data-source";
import { useAsyncResource } from "@/lib/data/use-async-resource";
import { useI18n } from "@/lib/i18n/provider";
import { formatDate, formatPhone } from "@/lib/utils/format";
import { listStaff } from "../api/staff-repository";
import { EMPTY_STAFF_FILTERS, filterStaff, type StaffFilters } from "../model/filters";
import { AddStaffSheet } from "./add-staff-sheet";

const EMPTY: StaffMember[] = [];

function StaffCard({ member, onOpen }: { member: StaffMember; onOpen: () => void }) {
  const { t, locale } = useI18n();
  return (
    <Card
      className="group flex flex-col p-0 transition-shadow hover:shadow-elevated"
      data-testid="staff-card"
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex flex-1 flex-col gap-4 rounded-lg p-5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        aria-label={`${t("common.viewDetails")}: ${member.name}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={member.name} className="size-11" fallbackClassName="text-sm" />
            <div className="min-w-0">
              <p className="truncate font-semibold">{member.name}</p>
              <p className="text-xs text-muted-foreground">{member.displayId}</p>
            </div>
          </div>
          <AccountStatusBadge status={member.status} />
        </div>
        <div className="space-y-1.5 text-[13px] text-muted-foreground">
          <p className="flex items-center gap-2">
            <BriefcaseIcon className="size-3.5" aria-hidden="true" />{" "}
            {t(`staffRoles.${member.staffRole}`)}
          </p>
          <p className="flex items-center gap-2 tabular-nums">
            <PhoneIcon className="size-3.5" aria-hidden="true" /> {formatPhone(member.phone)}
          </p>
        </div>
        <div className="mt-auto flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
          <span>{t("staff.joinedOn", { date: formatDate(member.joinedAt, locale) })}</span>
          <span>
            {t("staff.activeJobs")}:{" "}
            <span className="font-semibold text-foreground">{member.activeJobCount}</span>
          </span>
        </div>
      </button>
    </Card>
  );
}

export function StaffScreen({ openCreate = false }: { openCreate?: boolean }) {
  const { t, locale } = useI18n();
  const source = useDataSource();
  const resource = useAsyncResource(() => listStaff(source), [source]);
  const [filters, setFilters] = useState<StaffFilters>(EMPTY_STAFF_FILTERS);
  const [selected, setSelected] = useState<StaffMember | null>(null);
  const [createOpen, setCreateOpen] = useCreateAction(openCreate);

  const all = resource.status === "success" ? resource.data : EMPTY;
  const filtered = useMemo(() => filterStaff(all, filters), [all, filters]);
  const isFiltered = !!filters.query || filters.roles.length > 0 || filters.statuses.length > 0;

  return (
    <PageContainer>
      <PageHeader
        title={t("staff.title")}
        description={t("staff.description")}
        actions={
          <>
            <DemoToggle />
            <Button onClick={() => setCreateOpen(true)} data-testid="add-staff">
              <UserPlusIcon /> {t("staff.addStaff")}
            </Button>
          </>
        }
      />
      <Card className="flex flex-col gap-2 p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchInput
          value={filters.query}
          onValueChange={(query) => setFilters((f) => ({ ...f, query }))}
          placeholder={t("staff.searchPlaceholder")}
          className="sm:max-w-sm"
          data-testid="staff-search"
        />
        <div className="flex flex-wrap gap-2">
          <FilterDropdown<StaffRole>
            label={t("staff.roleFilter")}
            options={STAFF_ROLES.map((r) => ({ value: r, label: t(`staffRoles.${r}`) }))}
            selected={filters.roles}
            onChange={(roles) => setFilters((f) => ({ ...f, roles }))}
          />
          <FilterDropdown<AccountStatus>
            label={t("common.status")}
            options={ACCOUNT_STATUSES.map((s) => ({ value: s, label: t(`status.account.${s}`) }))}
            selected={filters.statuses}
            onChange={(statuses) => setFilters((f) => ({ ...f, statuses }))}
          />
          {isFiltered ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-9"
              onClick={() => setFilters(EMPTY_STAFF_FILTERS)}
            >
              {t("common.clearFilters")}
            </Button>
          ) : null}
        </div>
      </Card>

      {resource.status === "loading" ? (
        <LoadingSkeleton variant="cards" rows={6} />
      ) : resource.status === "error" ? (
        <Card>
          <ErrorState onRetry={resource.reload} />
        </Card>
      ) : all.length === 0 ? (
        <Card>
          <EmptyState
            icon={UserCogIcon}
            title={t("staff.emptyTitle")}
            description={t("staff.emptyDescription")}
            action={
              <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)}>
                <UserPlusIcon /> {t("staff.addStaff")}
              </Button>
            }
          />
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState size="compact" icon={SearchXIcon} title={t("common.noResults")} />
        </Card>
      ) : (
        <div
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
          data-testid="staff-grid"
        >
          {filtered.map((m) => (
            <StaffCard key={m.id} member={m} onOpen={() => setSelected(m)} />
          ))}
        </div>
      )}

      <DetailDrawer
        open={!!selected}
        onOpenChange={(o) => !o && setSelected(null)}
        title={selected?.name ?? ""}
        description={
          selected ? `${selected.displayId} · ${t(`staffRoles.${selected.staffRole}`)}` : undefined
        }
        testId="staff-details"
      >
        {selected ? (
          <>
            <div className="flex items-center gap-3">
              <Avatar name={selected.name} className="size-12" />
              <AccountStatusBadge status={selected.status} />
            </div>
            <DetailSection title={t("common.details")}>
              <DetailList
                items={[
                  { label: t("staff.employeeId"), value: selected.displayId },
                  {
                    label: t("staff.role"),
                    value: <Badge tone="outline">{t(`staffRoles.${selected.staffRole}`)}</Badge>,
                  },
                  { label: t("common.phone"), value: formatPhone(selected.phone) },
                  {
                    label: t("common.email"),
                    value: selected.email ? (
                      <span className="inline-flex items-center gap-1.5">
                        <MailIcon className="size-3.5" aria-hidden="true" />
                        {selected.email}
                      </span>
                    ) : (
                      t("common.notSet")
                    ),
                  },
                  { label: t("staff.joined"), value: formatDate(selected.joinedAt, locale) },
                  { label: t("staff.activeJobs"), value: selected.activeJobCount },
                  {
                    label: t("staff.accountStatus"),
                    value: <AccountStatusBadge status={selected.status} />,
                  },
                ]}
              />
            </DetailSection>
            <DetailSection title={t("staff.loginAccess")} action={<PhaseBadge phase={2} />}>
              <div className="flex gap-3 rounded-lg border border-dashed border-border bg-muted/40 p-3 text-[13px] text-muted-foreground">
                <LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>{t("staff.loginAccessNote")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" disabled>
                  <KeyRoundIcon /> {t("staff.loginAccess")}
                </Button>
              </div>
            </DetailSection>
          </>
        ) : null}
      </DetailDrawer>
      <AddStaffSheet open={createOpen} onOpenChange={setCreateOpen} />
    </PageContainer>
  );
}
