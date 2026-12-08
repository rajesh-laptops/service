"use client";

import { REPAIR_STAGES, repairBucketOf, repairStageOf, templateForStatus, type RepairBucket, type RepairStage, type WaTemplateKey } from "@lsc/business-rules";
import { AGGREGATE_DOC, problemSummary } from "@lsc/constants";
import type { DashboardAggregateDoc, ServiceJobDoc, TimelineEvent } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { CheckIcon, ClipboardListIcon, EyeIcon, HistoryIcon, Loader2Icon, PencilIcon, PlusIcon, RefreshCwIcon, SearchIcon, Trash2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { toast } from "sonner";
import { ActionDialog } from "@/components/app/action-dialog";
import { PortalPage } from "@/components/app/page";
import { Timeline } from "@/components/app/timeline";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { ServiceStatusBadge } from "@/components/feedback/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useReady } from "@/features/admin/operations";
import { runCommand } from "@/lib/api/client";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { formatDate, formatPhone, toBusinessDateKey } from "@/lib/utils/format";
import { WhatsAppButton, WhatsAppComposer } from "./whatsapp";

type Job = ServiceJobDoc & { id: string };
const PAGE_SIZE = 20;
const STAT_BUCKETS: RepairBucket[] = ["received", "in_progress", "repaired", "ready", "delivered"];
const BUCKET_TONE: Record<RepairBucket, string> = {
  received: "text-sky-700 bg-sky-50 ring-sky-200",
  in_progress: "text-amber-700 bg-amber-50 ring-amber-200",
  repaired: "text-violet-700 bg-violet-50 ring-violet-200",
  ready: "text-emerald-700 bg-emerald-50 ring-emerald-200",
  delivered: "text-slate-700 bg-slate-50 ring-slate-200",
  cancelled: "text-rose-700 bg-rose-50 ring-rose-200",
};

const digits = (s: string) => s.replace(/\D/g, "");

/** Matches Repair ID, old IDs, Laptop ID, customer name, mobile (any format) and laptop brand/model. */
export function matchesRepairSearch(j: Pick<Job, "repairId" | "code" | "previousRepairIds" | "laptopId" | "customerName" | "customerPhone" | "laptop" | "problemDescription" | "problems">, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = `${j.repairId ?? ""} ${j.code} ${(j.previousRepairIds ?? []).join(" ")} ${j.laptopId ?? ""} ${j.customerName} ${j.laptop.brand} ${j.laptop.model} ${problemSummary(j.problems, j.problemDescription)}`.toLowerCase();
  const phone = digits(j.customerPhone).slice(-10);
  // A number typed any way: "98765 43210", "+91 98765", "091-9876…".
  if (/^[\d\s+()-]+$/.test(q)) {
    let d = digits(q);
    if (q.startsWith("+91") || (d.length > 10 && d.startsWith("91"))) d = d.slice(2);
    else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
    if (d.length >= 3 && phone.includes(d)) return true;
  }
  return q.split(/\s+/).every((w) => hay.includes(w) || (digits(w).length >= 3 && phone.includes(digits(w).replace(/^91(?=\d{10}$)/, ""))));
}

/**
 * The shop owner's main screen: live repair list with totals, search, status and date filters,
 * newest first, paginated, and one-tap actions on every repair.
 */
export function RepairDashboard({ basePath, newHref }: { basePath: string; newHref: string }) {
  const { t, locale } = useI18n();
  const { ready, has, profile } = useReady();
  const isAdmin = profile?.role === "admin";
  // Latest 300 repairs live (fast on phones); "Load older repairs" adds 300 more at a time.
  const [max, setMax] = useState(300);
  // Exact totals for every status come from the server-maintained counters (not from the loaded rows).
  const summary = useLiveDoc<DashboardAggregateDoc>(ready && has("dashboard.view") ? `dashboardAggregates/${AGGREGATE_DOC}` : null, [ready]);
  const state = useLiveCollection<ServiceJobDoc>(ready ? "serviceJobs" : null, [orderBy("createdAt", "desc")], [ready, max], max);
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search);
  const [bucket, setBucket] = useState<RepairBucket | "all">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);

  const rows = useMemo(() => state.data ?? [], [state.data]);
  const counts = useMemo(() => {
    const c: Record<RepairBucket, number> = { received: 0, in_progress: 0, repaired: 0, ready: 0, delivered: 0, cancelled: 0 };
    const byStatus = summary.data?.servicesByStatus as Partial<Record<ServiceJobDoc["status"], number>> | undefined;
    if (byStatus) {
      for (const [st, n] of Object.entries(byStatus)) if (typeof n === "number" && n > 0) c[repairBucketOf(st as ServiceJobDoc["status"])] += n;
    } else {
      for (const j of rows) c[repairBucketOf(j.status)]++;
    }
    return c;
  }, [rows, summary.data]);
  const totalAll = summary.data?.servicesByStatus ? Object.values(counts).reduce((a, b) => a + b, 0) : rows.length;
  const filtered = useMemo(
    () =>
      rows.filter((j) => {
        if (bucket !== "all" && repairBucketOf(j.status) !== bucket) return false;
        if (from || to) {
          const key = j.createdAt?.toDate ? toBusinessDateKey(j.createdAt.toDate()) : "";
          if (from && key < from) return false;
          if (to && key > to) return false;
        }
        return matchesRepairSearch(j, query);
      }),
    [rows, bucket, from, to, query],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
  const filtersOn = !!search || bucket !== "all" || !!from || !!to;
  const reset = () => {
    setSearch("");
    setBucket("all");
    setFrom("");
    setTo("");
    setPage(0);
  };

  return (
    <PortalPage
      title={t("repairs.title")}
      description={t("repairs.description")}
      actions={
        has("services.create") ? (
          <Button asChild size="lg" className="press-effect" data-testid="walk-in">
            <Link href={newHref}>
              <PlusIcon /> {t("register.button")}
            </Link>
          </Button>
        ) : null
      }
    >
      {/* Totals */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6" data-testid="repair-stats">
        <StatCard label={t("repairs.stats.total")} value={totalAll} active={bucket === "all"} onClick={() => { setBucket("all"); setPage(0); }} loading={state.status === "loading"} tone="text-primary bg-primary-soft/60 ring-primary/20" />
        {STAT_BUCKETS.map((b) => (
          <StatCard key={b} label={t(`repairs.buckets.${b}`)} value={counts[b]} active={bucket === b} onClick={() => { setBucket(bucket === b ? "all" : b); setPage(0); }} loading={state.status === "loading"} tone={BUCKET_TONE[b]} />
        ))}
      </div>

      {/* Search & filters */}
      <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-3 shadow-sm lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            placeholder={t("repairs.searchPlaceholder")}
            className="h-10 pl-9"
            aria-label={t("repairs.searchPlaceholder")}
            data-testid="repair-search"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={bucket}
            onChange={(e) => { setBucket(e.target.value as RepairBucket | "all"); setPage(0); }}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            aria-label={t("common.status")}
            data-testid="repair-status-filter"
          >
            <option value="all">{t("repairs.allStatuses")}</option>
            {[...STAT_BUCKETS, "cancelled" as const].map((b) => (
              <option key={b} value={b}>{t(`repairs.buckets.${b}`)}</option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {t("repairs.from")}
            <Input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPage(0); }} className="h-10 w-[150px]" data-testid="repair-from" />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {t("repairs.to")}
            <Input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPage(0); }} className="h-10 w-[150px]" data-testid="repair-to" />
          </label>
          {filtersOn ? (
            <Button variant="ghost" onClick={reset} data-testid="repair-reset">
              <XIcon /> {t("repairs.reset")}
            </Button>
          ) : null}
        </div>
      </div>

      {/* List */}
      {state.status === "error" ? (
        <ErrorState />
      ) : state.status === "loading" ? (
        <div className="space-y-2.5" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="skeleton-shimmer h-24 rounded-2xl bg-muted" />
          ))}
        </div>
      ) : !filtered.length ? (
        <EmptyState icon={ClipboardListIcon} title={filtersOn ? t("repairs.noMatch") : t("services.empty")} />
      ) : (
        <div className="space-y-2.5" data-testid="repair-list">
          {visible.map((j) => (
            <RepairRow key={j.id} job={j} basePath={basePath} locale={locale} canUpdate={has("services.update")} canDelete={isAdmin} />
          ))}
        </div>
      )}

      {/* Pagination */}
      {filtered.length > PAGE_SIZE ? (
        <div className="flex items-center justify-between gap-3 text-sm">
          <p className="text-muted-foreground">{t("repairs.showing", { from: current * PAGE_SIZE + 1, to: Math.min(filtered.length, (current + 1) * PAGE_SIZE), total: filtered.length })}</p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)} data-testid="repair-prev">{t("common.previous")}</Button>
            <span className="tabular-nums">{current + 1} / {pages}</span>
            <Button variant="outline" size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} data-testid="repair-next">{t("common.next")}</Button>
          </div>
        </div>
      ) : null}
      {rows.length >= max ? (
        <div className="text-center">
          <p className="mb-2 text-xs text-muted-foreground">{t("repairs.showingLatest", { count: rows.length })}</p>
          <Button variant="outline" onClick={() => setMax((m) => m + 300)} data-testid="repair-load-older">{t("repairs.loadOlder")}</Button>
        </div>
      ) : null}
    </PortalPage>
  );
}

function StatCard({ label, value, tone, active, onClick, loading }: { label: string; value: number; tone: string; active: boolean; onClick: () => void; loading: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn("press-effect rounded-2xl p-3 text-left ring-1 transition-all hover:-translate-y-0.5 hover:shadow-sm", tone, active ? "ring-2 shadow-sm" : "")}
    >
      <p className="text-xs font-medium opacity-80">{label}</p>
      {loading ? <div className="skeleton-shimmer mt-1 h-7 w-10 rounded bg-black/5" /> : <p className="mt-0.5 text-2xl font-bold tabular-nums">{value}</p>}
    </button>
  );
}

function RepairRow({ job, basePath, locale, canUpdate, canDelete }: { job: Job; basePath: string; locale: "en" | "te" | "hi"; canUpdate: boolean; canDelete: boolean }) {
  const { t } = useI18n();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [stageOpen, setStageOpen] = useState(false);
  const [notify, setNotify] = useState<WaTemplateKey | null>(null);
  const done = ["delivered", "cancelled"].includes(repairBucketOf(job.status));
  return (
    <article className="animate-card-enter rounded-2xl border border-border bg-card p-3.5 shadow-sm transition-shadow hover:shadow-md sm:p-4" data-testid="repair-row">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Link href={`${basePath}/${job.id}`} className="grid min-w-0 flex-1 gap-x-4 gap-y-1 sm:grid-cols-[120px_1fr_1fr]">
          <div>
            <p className="font-mono text-sm font-bold text-primary">{job.repairId ?? job.code}</p>
            <p className="text-[11px] text-muted-foreground">{job.createdAt?.toDate ? formatDate(job.createdAt.toDate(), locale) : ""}</p>
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold">{job.customerName}</p>
            <p className="text-xs text-muted-foreground">{formatPhone(job.customerPhone)}</p>
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{job.laptop.brand} {job.laptop.model}</p>
            <p className="truncate text-xs text-muted-foreground">{problemSummary(job.problems, job.problemDescription) || "—"}</p>
          </div>
        </Link>
        <div className="flex flex-wrap items-center gap-1.5">
          <ServiceStatusBadge status={job.status} />
          <Button asChild variant="ghost" size="icon-sm" aria-label={t("repairs.actions.view")} title={t("repairs.actions.view")}>
            <Link href={`${basePath}/${job.id}`}><EyeIcon /></Link>
          </Button>
          {canUpdate ? <EditRepairDialog job={job} /> : null}
          {canUpdate && !done ? (
            <Button variant="outline" size="sm" onClick={() => setStageOpen(true)} data-testid="repair-update-status">
              <RefreshCwIcon /> {t("repairs.actions.status")}
            </Button>
          ) : null}
          <Button variant="ghost" size="icon-sm" onClick={() => setHistoryOpen(true)} aria-label={t("repairs.actions.history")} title={t("repairs.actions.history")} data-testid="repair-history">
            <HistoryIcon />
          </Button>
          <WhatsAppButton job={job} serviceId={job.id} />
          {canDelete ? (
            <ActionDialog
              command="deleteServiceJob"
              title={t("jobDelete.title")}
              description={t("jobDelete.body")}
              triggerLabel={<><Trash2Icon /><span className="sr-only">{t("jobDelete.button")}</span></>}
              triggerVariant="ghost"
              triggerSize="icon-sm"
              triggerTestId="repair-delete"
              schema={S.deleteServiceJobSchema}
              extra={{ serviceId: job.id }}
              success={t("jobDelete.done")}
              fields={[{ name: "reason", label: t("common.reason"), type: "text", required: true }]}
            />
          ) : null}
        </div>
      </div>
      {historyOpen ? <HistoryDialog job={job} open={historyOpen} onOpenChange={setHistoryOpen} /> : null}
      {stageOpen ? (
        <StageDialog
          job={job}
          open={stageOpen}
          onOpenChange={setStageOpen}
          onChanged={(status) => setNotify(templateForStatus(status))}
        />
      ) : null}
      {notify ? <WhatsAppComposer job={job} serviceId={job.id} open onOpenChange={(o) => !o && setNotify(null)} initialTemplate={notify} /> : null}
    </article>
  );
}

function EditRepairDialog({ job }: { job: Job }) {
  const { t } = useI18n();
  return (
    <ActionDialog
      command="updateRepairDetails"
      title={t("repairs.editTitle", { id: job.repairId ?? job.code })}
      triggerLabel={<><PencilIcon /><span className="sr-only">{t("repairs.actions.edit")}</span></>}
      triggerVariant="ghost"
      triggerSize="icon-sm"
      triggerTestId="repair-edit"
      wide
      schema={S.updateRepairDetailsSchema}
      extra={{ serviceId: job.id }}
      success={t("repairs.saved")}
      initial={{
        customerName: job.customerName,
        customerPhone: job.customerPhone,
        brand: job.laptop.brand,
        model: job.laptop.model,
        problems: job.problems ?? [],
        problemDescription: job.problemDescription,
        estimatedAmountPaise: job.estimatedAmountPaise ? String(job.estimatedAmountPaise / 100) : "",
      }}
      transform={(i) => ({ ...i, estimatedAmountPaise: i.estimatedAmountPaise ?? null })}
      fields={[
        { name: "customerName", label: t("fields.customerName"), type: "text", required: true },
        { name: "customerPhone", label: t("fields.mobile"), type: "phone", required: true },
        { name: "brand", label: t("fields.brand"), type: "text", required: true },
        { name: "model", label: t("fields.model"), type: "text", required: true },
        { name: "problems", label: t("problems.label"), type: "problems", wide: true },
        { name: "problemDescription", label: t("problems.details"), type: "textarea", wide: true },
        { name: "estimatedAmountPaise", label: t("register.estimateOptional"), type: "money" },
      ]}
    />
  );
}

function StageDialog({ job, open, onOpenChange, onChanged }: { job: Job; open: boolean; onOpenChange: (o: boolean) => void; onChanged: (status: ServiceJobDoc["status"]) => void }) {
  const { t } = useI18n();
  const current = repairStageOf(job.status);
  const currentIdx = current ? REPAIR_STAGES.indexOf(current) : -1;
  const [busy, setBusy] = useState<RepairStage | null>(null);
  const move = async (stage: RepairStage) => {
    setBusy(stage);
    const res = await runCommand<{ status: ServiceJobDoc["status"]; changed: boolean }>("setRepairStage", { serviceId: job.id, stage });
    setBusy(null);
    if (!res.ok) return toast.error(res.error.message);
    toast.success(t("repairs.statusUpdated", { stage: t(`repairs.stages.${stage}`) }));
    onOpenChange(false);
    if (res.data.changed) onChanged(res.data.status);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("repairs.actions.status")}</DialogTitle>
          <DialogDescription>{job.repairId ?? job.code} · {job.customerName}</DialogDescription>
        </DialogHeader>
        <ol className="grid gap-1.5" data-testid="stage-list">
          {REPAIR_STAGES.map((s, i) => {
            const isCurrent = s === current;
            const past = currentIdx >= 0 && i < currentIdx;
            return (
              <li key={s}>
                <button
                  type="button"
                  disabled={past || isCurrent || !!busy}
                  onClick={() => void move(s)}
                  data-testid={`stage-${s}`}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors",
                    isCurrent ? "border-primary bg-primary-soft/60 font-semibold" : past ? "border-transparent text-muted-foreground" : "border-border hover:border-primary hover:bg-primary-soft/30",
                  )}
                >
                  <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold", past || isCurrent ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                    {busy === s ? <Loader2Icon className="size-3.5 animate-spin" /> : past ? <CheckIcon className="size-3.5" /> : i + 1}
                  </span>
                  <span className="flex-1">{t(`repairs.stages.${s}`)}</span>
                  {isCurrent ? <span className="text-xs text-primary">{t("repairs.current")}</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
        <p className="text-xs text-muted-foreground">{t("repairs.stageHint")}</p>
      </DialogContent>
    </Dialog>
  );
}

function HistoryDialog({ job, open, onOpenChange }: { job: Job; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const events = useLiveCollection<TimelineEvent>(open ? `serviceJobs/${job.id}/timeline` : null, [orderBy("at", "desc")], [open, job.id], 200);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl" closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("repairs.actions.history")}</DialogTitle>
          <DialogDescription>{job.repairId ?? job.code} · {job.customerName}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto pr-1">
          {events.status === "loading" ? <div className="skeleton-shimmer h-40 rounded-xl bg-muted" /> : events.status === "error" ? <ErrorState /> : <Timeline events={events.data ?? []} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
