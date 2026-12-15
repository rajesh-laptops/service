"use client";

import { calculateEstimate } from "@lsc/business-rules";
import { ESTIMATE_LINE_TYPES, PAYMENT_METHODS, problemSummary, type EstimateLineType, type ServiceStatus } from "@lsc/constants";
import type { BusinessSettingsDoc, DiagnosisDoc, EstimateDoc, IntakeDoc, InventoryItemDoc, PaymentDoc, ServiceJobDoc, StaffProfile, TimelineEvent } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import { ArrowLeftIcon, CalendarClockIcon, ClipboardIcon, CopyIcon, FileDownIcon, Link2Icon, PlusIcon, ReceiptIcon, ShieldOffIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { VoiceNoteDialog } from "@/features/services/voice-note-dialog";
import { Money } from "@/components/app/money";
import { CustomerStatusDialog, CustomerStatusSteps } from "@/features/repairs/customer-status";
import { Timeline } from "@/components/app/timeline";
import { DetailList } from "@/components/dialogs/detail-drawer";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { EstimateStatusBadge, ServiceStatusBadge } from "@/components/feedback/status-badge";
import { PageContainer } from "@/components/layouts/page-container";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/features/auth/auth-provider";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection, useStaffProfiles, useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate, formatDateTime, toBusinessDateKey } from "@/lib/utils/format";
import { problemLabel } from "@lsc/constants";
import { RepairPhotos } from "@/features/services/repair-photos";
import { CustomerPhoneWithActions } from "@/features/customers/customer-contact-actions";
import { WhatsAppButton, WhatsAppComposer } from "@/features/repairs/whatsapp";

type Job = ServiceJobDoc & { id: string };

function JobCustomerContact({ job }: { job: Job }) {
  const [waOpen, setWaOpen] = useState(false);
  return (
    <>
      <CustomerPhoneWithActions
        phone={job.customerPhone}
        customerName={job.customerName}
        onWhatsAppClick={() => setWaOpen(true)}
        size="sm"
        testIdPrefix="job-customer-contact"
      />
      {waOpen ? <WhatsAppComposer job={job} serviceId={job.id} open={waOpen} onOpenChange={setWaOpen} /> : null}
    </>
  );
}

const ETA_LOCKED_STATUSES: ServiceStatus[] = ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED", "CANCELLED"];

function usePerms() {
  const { profile } = useAuth();
  const has = (p: string) => profile?.role === "admin" || (profile?.role === "staff" && profile.permissions.includes(p as never));
  return { has, isAdmin: profile?.role === "admin", profile };
}

/* ----------------------------- approval link modal ------------------------- */

function ApprovalLinkDialog({
  link,
  onClose,
}: {
  link: { path: string; expiresAt?: string | null } | null;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const url = link ? `${typeof window !== "undefined" ? window.location.origin : ""}${link.path}` : "";
  return (
    <Dialog open={!!link} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("estimate.approvalLinkTitle")}</DialogTitle>
          <DialogDescription>{t("estimate.approvalLinkBody")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input readOnly value={url} data-testid="approval-link-url" aria-label={t("estimate.approvalLinkTitle")} className="font-mono text-xs" />
            <Button
             
              size="sm"
              onClick={() =>
                navigator.clipboard
                  .writeText(url)
                  .then(() => toast.success(t("estimate.copiedApprovalLink")), () => toast.error(t("common.copyFailed")))
              }
              data-testid="copy-approval-link"
            >
              <CopyIcon className="size-4" /> {t("estimate.copyApprovalLink")}
            </Button>
          </div>
          {link?.expiresAt ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              {t("estimate.approvalLinkExpires", { date: formatDateTime(link.expiresAt, locale) })}
            </p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* --------------------------------- ETA dialog ------------------------------ */

function EtaDialog({ job }: { job: Job }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const currentKey = job.estimatedDeliveryAt ? toBusinessDateKey(job.estimatedDeliveryAt.toDate()) : "";
  const [date, setDate] = useState(currentKey);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { run, pending } = useCommand("updateEstimatedDelivery");

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setDate(job.estimatedDeliveryAt ? toBusinessDateKey(job.estimatedDeliveryAt.toDate()) : "");
      setReason("");
      setError(null);
    }
  };

  const save = async (targetDate: string | null) => {
    setError(null);
    const payload = {
      serviceId: job.id,
      estimatedDeliveryDate: targetDate,
      reason: reason.trim() || undefined,
    };
    const parsed = S.updateEstimatedDeliverySchema.safeParse(payload);
    if (!parsed.success) {
      setError(t((parsed.error.issues[0]?.message ?? "validation.invalidDate") as TranslationKey));
      return;
    }
    const res = await run(payload);
    if (res.ok) {
      toast.success(targetDate ? t("job.toasts.etaUpdated") : t("job.eta.cleared"));
      setOpen(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" data-testid="action-eta">
          <CalendarClockIcon className="size-4" /> {t("job.actions.setEta")}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("job.eta.title")}</DialogTitle>
          <DialogDescription>{t("job.eta.description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-1.5">
            <Label htmlFor="eta-date">{t("job.eta.dateLabel")}</Label>
            <Input
              id="eta-date"
              type="date"
              min={toBusinessDateKey(new Date())}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              data-testid="eta-date-input"
            />
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            <Label htmlFor="eta-reason">{t("job.eta.reasonLabel")}</Label>
            <Input
              id="eta-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              data-testid="eta-reason-input"
            />
          </div>
          {error ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {job.estimatedDeliveryAt ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => void save(null)}
                data-testid="eta-clear"
              >
                {t("job.eta.clear")}
              </Button>
            ) : (
              <span />
            )}
            <Button
              type="button"
             
              disabled={pending || !date}
              onClick={() => void save(date)}
              data-testid="eta-save"
            >
              {pending ? t("common.saving") : t("common.saveChanges")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* --------------------------------- intake --------------------------------- */

function IntakeAction({ job }: { job: Job }) {
  const { t } = useI18n();
  const cond = ["good", "minor_wear", "damaged", "not_working", "not_checked"].map((v) => ({ value: v, label: t(`intake.conditions.${v}` as TranslationKey) }));
  return (
    <ActionDialog
      command="completeServiceIntake"
      title={t("job.actions.intake")}
      triggerLabel={t("job.actions.intake")}
      triggerTestId="action-intake"
      schema={S.completeIntakeSchema}
      extra={{ serviceId: job.id }}
      wide
      initial={{ "intake.customerReportedIssue": job.problemDescription, serialNumber: job.laptop.serialNumber ?? "" }}
      success={t("job.toasts.intake")}
      fields={[
        { name: "serialNumber", label: t("fields.serialNumber"), type: "text" },
        { name: "intake.deviceCondition", label: t("intake.device"), type: "select", options: cond, required: true },
        { name: "intake.screenCondition", label: t("intake.screen"), type: "select", options: cond, required: true },
        { name: "intake.bodyCondition", label: t("intake.body"), type: "select", options: cond, required: true },
        { name: "intake.keyboardCondition", label: t("intake.keyboard"), type: "select", options: cond, required: true },
        { name: "intake.powerCondition", label: t("intake.power"), type: "select", required: true, options: ["powers_on", "no_power", "intermittent", "not_checked"].map((v) => ({ value: v, label: t(`intake.powerOptions.${v}` as TranslationKey) })) },
        { name: "intake.visibleDamage", label: t("intake.visibleDamage"), type: "text" },
        { name: "intake.chargerReceived", label: t("intake.charger"), type: "switch" },
        { name: "intake.bagReceived", label: t("intake.bag"), type: "switch" },
        { name: "intake.waterDamageIndicators", label: t("intake.water"), type: "switch" },
        { name: "intake.otherAccessories", label: t("intake.otherAccessories"), type: "text" },
        { name: "intake.customerReportedIssue", label: t("intake.reportedIssue"), type: "textarea", wide: true },
        { name: "intake.photos", label: t("intake.photos"), type: "files", folder: `customers/${job.customerId}/services/${job.id}/intake`, wide: true },
        { name: "intake.customerAcknowledged", label: t("intake.acknowledged"), type: "checkbox", wide: true },
      ]}
    />
  );
}

/* ------------------------------- estimates -------------------------------- */

interface Line {
  type: EstimateLineType;
  description: string;
  quantity: string;
  unitPrice: string;
}

function EstimateEditor({
  job,
  gstBps,
  onApprovalLink,
}: {
  job: Job;
  gstBps: number;
  onApprovalLink: (link: { path: string; expiresAt?: string | null }) => void;
}) {
  const { t, tm } = useI18n();
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>([{ type: "labour", description: "", quantity: "1", unitPrice: "" }]);
  const [discount, setDiscount] = useState("");
  const [validUntil, setValidUntil] = useState(() => toBusinessDateKey(new Date(Date.now() + 7 * 86_400_000)));
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { run, pending } = useCommand<{ approvalPath?: string | null; approvalTokenExpiresAt?: string | null }>("publishEstimate", {
    success: t("job.toasts.estimate"),
  });
  const input = {
    serviceId: job.id,
    lines: lines.map((l) => ({ type: l.type, description: l.description, quantity: Number(l.quantity), unitPricePaise: Math.round(Number(l.unitPrice || 0) * 100) })),
    discountPaise: Math.round(Number(discount || 0) * 100),
    validUntil,
    notes: notes || undefined,
  };
  let totals: ReturnType<typeof calculateEstimate> | null = null;
  try {
    totals = calculateEstimate(input.lines.map((l) => ({ quantity: Number.isInteger(l.quantity) ? l.quantity : 0, unitPricePaise: l.unitPricePaise })), input.discountPaise, gstBps);
  } catch {
    totals = null;
  }
  const submit = async () => {
    const parsed = S.publishEstimateSchema.safeParse(input);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "validation.required");
    if (!totals) return setError("validation.invalidAmount");
    setError(null);
    const res = await run(input);
    if (res.ok) {
      setOpen(false);
      if (res.data.approvalPath) {
        onApprovalLink({ path: res.data.approvalPath, expiresAt: res.data.approvalTokenExpiresAt ?? null });
      }
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" data-testid="action-estimate">{t("job.actions.estimate")}</Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl" closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("job.actions.estimate")}</DialogTitle>
          <DialogDescription>{t("estimate.editorHint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2.5">
          {lines.map((l, idx) => (
            <div key={idx} className="grid grid-cols-2 gap-2 rounded-lg border border-border/70 bg-muted/25 p-2.5 sm:grid-cols-12 sm:border-0 sm:bg-transparent sm:p-0">
              <Select value={l.type} onValueChange={(v) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, type: v as EstimateLineType } : x)))}>
                <SelectTrigger className="col-span-2 sm:col-span-3" aria-label={t("estimate.type")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ESTIMATE_LINE_TYPES.map((x) => (
                    <SelectItem key={x} value={x}>{t(`estimate.lineTypes.${x}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input className="col-span-2 sm:col-span-5" placeholder={t("estimate.description")} aria-label={t("estimate.description")} value={l.description} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))} />
              <Input className="col-span-1 sm:col-span-1" type="number" min="1" aria-label={t("estimate.qty")} value={l.quantity} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))} />
              <div className="col-span-1 flex items-center gap-1.5 sm:col-span-3">
                <Input className="flex-1" type="number" min="0" step="0.01" placeholder="₹" aria-label={t("estimate.unitPrice")} value={l.unitPrice} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, unitPrice: e.target.value } : x)))} />
                <Button variant="ghost" size="icon" aria-label={t("common.remove")} disabled={lines.length === 1} onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}>
                  <Trash2Icon />
                </Button>
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setLines((p) => [...p, { type: "part", description: "", quantity: "1", unitPrice: "" }])}>
            <PlusIcon /> {t("estimate.addLine")}
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="grid grid-cols-1 gap-1 text-[13px] font-medium">{t("estimate.discount")}<Input type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
          <label className="grid grid-cols-1 gap-1 text-[13px] font-medium">{t("estimate.validUntil")}<Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} /></label>
          <label className="grid grid-cols-1 gap-1 text-[13px] font-medium">{t("common.notes")}<Input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        </div>
        {totals ? (
          <dl className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/50 p-3.5 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted-foreground">{t("estimate.subtotal")}</dt><dd className="tabular-nums"><Money paise={totals.subtotalPaise} /></dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("estimate.discount")}</dt><dd className="tabular-nums"><Money paise={totals.discountPaise} /></dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("estimate.tax", { rate: (gstBps / 100).toFixed(0) })}</dt><dd className="tabular-nums"><Money paise={totals.taxPaise} /></dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("estimate.total")}</dt><dd className="font-semibold text-foreground tabular-nums" data-testid="estimate-total"><Money paise={totals.totalPaise} /></dd></div>
          </dl>
        ) : null}
        {error ? <p role="alert" className="animate-tab-enter text-xs font-medium text-destructive">{tm(error)}</p> : null}
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending} data-testid="estimate-submit">{pending ? t("common.saving") : t("estimate.publish")}</Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("estimate.serverNote")}</p>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ action bar -------------------------------- */

function JobActions({
  job,
  staff,
  items,
  gstBps,
  onApprovalLink,
}: {
  job: Job;
  staff: (StaffProfile & { id: string })[];
  items: (InventoryItemDoc & { id: string })[];
  gstBps: number;
  onApprovalLink: (link: { path: string; expiresAt?: string | null }) => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const { has, isAdmin } = usePerms();
  const s = job.status;
  const outstanding = Math.max(0, job.finance.chargesTotalPaise - job.finance.netPaidPaise);
  const collection = ["READY_FOR_COLLECTION", "PAYMENT_PENDING", "PARTIALLY_PAID", "PAID"].includes(s);
  return (
    <div className="flex flex-wrap gap-2" data-testid="job-actions">
      {has("services.update") && !job.intakeCompleted ? <IntakeAction job={job} /> : null}
      {has("services.update") && !ETA_LOCKED_STATUSES.includes(s) ? <EtaDialog job={job} /> : null}
      {has("services.assign") && !ETA_LOCKED_STATUSES.includes(s) ? (
        <ActionDialog command="assignTechnician" title={t("job.actions.assign")} triggerLabel={job.assignedTechnicianId ? t("job.actions.reassign") : t("job.actions.assign")} triggerVariant="outline" triggerTestId="action-assign" schema={S.assignTechnicianSchema} extra={{ serviceId: job.id }} success={t("job.toasts.assigned")} fields={[{ name: "technicianId", label: t("fields.technician"), type: "select", required: true, options: staff.filter((x) => x.status === "active").map((x) => ({ value: x.id, label: `${x.name} · ${t(`designations.${x.designation}`)}` })) }, { name: "note", label: t("common.notes"), type: "text" }]} />
      ) : null}
      {has("diagnosis.create") && ["ASSIGNED_TO_TECHNICIAN", "DIAGNOSIS_PENDING", "DIAGNOSIS_IN_PROGRESS"].includes(s) ? (
        <ActionDialog command="createDiagnosis" title={t("job.actions.diagnosis")} triggerLabel={t("job.actions.diagnosis")} triggerTestId="action-diagnosis" schema={S.diagnosisSchema} extra={{ serviceId: job.id, partsRequired: [] }} wide success={t("job.toasts.diagnosis")} fields={[
          { name: "inspectionFindings", label: t("diagnosis.findings"), type: "textarea", required: true, wide: true },
          { name: "rootCause", label: t("diagnosis.rootCause"), type: "text", required: true },
          { name: "recommendedRepair", label: t("diagnosis.recommended"), type: "text", required: true },
          { name: "estimatedLabourPaise", label: t("diagnosis.labour"), type: "money", required: true },
          { name: "estimatedHours", label: t("diagnosis.hours"), type: "number", required: true },
          { name: "riskNotes", label: t("diagnosis.risks"), type: "textarea", wide: true },
          { name: "attachments", label: t("diagnosis.attachments"), type: "files", folder: `customers/${job.customerId}/services/${job.id}/diagnosis`, wide: true },
        ]} />
      ) : null}
      {has("estimates.create") && ["DIAGNOSIS_COMPLETED", "ESTIMATE_PREPARED", "AWAITING_CUSTOMER_APPROVAL", "REJECTED", "REPAIR_IN_PROGRESS"].includes(s) ? (
        <EstimateEditor job={job} gstBps={gstBps} onApprovalLink={onApprovalLink} />
      ) : null}
      {has("estimates.approve") && s === "AWAITING_CUSTOMER_APPROVAL" && job.currentEstimateId ? <DecisionOnBehalf job={job} /> : null}
      {has("services.update") && s === "REPAIR_PENDING" ? <CommandButton command="recordRepairUpdate" input={{ serviceId: job.id, message: "Repair started", startRepair: true }} label={t("job.actions.startRepair")} success={t("job.toasts.updated")} variant="default" testId="action-start-repair" /> : null}
      {has("services.update") && ["REPAIR_IN_PROGRESS", "PARTS_REQUIRED", "PARTS_ORDERED", "PARTS_RECEIVED", "TESTING_FAILED"].includes(s) ? (
        <>
          <ActionDialog command="recordRepairUpdate" title={t("job.actions.repairUpdate")} triggerLabel={t("job.actions.repairUpdate")} triggerTestId="action-repair-update" schema={S.repairUpdateSchema} extra={{ serviceId: job.id }} success={t("job.toasts.updated")} fields={[
            { name: "message", label: t("repair.message"), type: "textarea", required: true },
            { name: "visibility", label: t("repair.visibility"), type: "select", options: [{ value: "customer", label: t("repair.visibleToCustomer") }, { value: "internal", label: t("repair.internalOnly") }] },
            { name: "markCompleted", label: t("repair.markCompleted"), type: "switch" },
            { name: "partsDelayed", label: t("repair.partsDelayed"), type: "switch" },
            { name: "attachments", label: t("repair.photos"), type: "files", folder: `customers/${job.customerId}/services/${job.id}/repair` },
          ]} initial={{ visibility: "customer" }} />
          <ActionDialog command="requestParts" title={t("job.actions.requestParts")} triggerLabel={t("job.actions.requestParts")} triggerVariant="outline" schema={S.requestPartsSchema} extra={{ serviceId: job.id }} success={t("job.toasts.partsRequested")} fields={[
            { name: "items.0.description", label: t("parts.description"), type: "text", required: true },
            { name: "items.0.quantity", label: t("parts.quantity"), type: "number", required: true },
            { name: "ordered", label: t("parts.ordered"), type: "switch" },
            { name: "note", label: t("common.notes"), type: "text" },
          ]} initial={{ "items.0.quantity": "1" }} />
          {["PARTS_REQUIRED", "PARTS_ORDERED"].includes(s) ? <CommandButton command="markPartsReceived" input={{ serviceId: job.id }} label={t("job.actions.partsReceived")} success={t("job.toasts.updated")} /> : null}
          {items.length ? (
            <ActionDialog command="recordPartsConsumption" title={t("job.actions.useParts")} triggerLabel={t("job.actions.useParts")} triggerVariant="outline" triggerTestId="action-use-parts" schema={S.partsUsageSchema} extra={{ serviceId: job.id }} success={t("job.toasts.partsUsed")} fields={[
              { name: "inventoryItemId", label: t("parts.item"), type: "select", required: true, options: items.filter((x) => x.active).map((x) => ({ value: x.id, label: `${x.name} (${x.sku}) · ${x.stock - x.reserved}` })) },
              { name: "quantity", label: t("parts.quantity"), type: "number", required: true },
              { name: "fromReservation", label: t("parts.fromReservation"), type: "switch" },
            ]} initial={{ quantity: "1" }} />
          ) : null}
        </>
      ) : null}
      {has("services.update") && ["REPAIR_COMPLETED", "QUALITY_TESTING"].includes(s) ? (
        <ActionDialog command="completeQualityTesting" title={t("job.actions.testing")} triggerLabel={t("job.actions.testing")} triggerTestId="action-testing" schema={S.qualityTestingSchema} extra={{ serviceId: job.id }} success={t("job.toasts.tested")} fields={[
          { name: "result", label: t("testing.result"), type: "select", required: true, options: [{ value: "passed", label: t("testing.passed") }, { value: "failed", label: t("testing.failed") }] },
          ...["power", "display", "keyboard", "touchpad", "charging", "battery", "wifi", "audio", "ports"].map((c) => ({ name: `checks.${c}`, label: t(`testing.checks.${c}` as TranslationKey), type: "switch" as const })),
          { name: "notes", label: t("common.notes"), type: "textarea" },
          { name: "attachments", label: t("testing.evidence"), type: "files", folder: `customers/${job.customerId}/services/${job.id}/testing` },
        ]} />
      ) : null}
      {has("services.update") && (s === "TESTING_PASSED" || s === "REJECTED") ? <CommandButton command="markReadyForCollection" input={{ serviceId: job.id }} label={t("job.actions.ready")} success={t("job.toasts.ready")} variant="default" testId="action-ready" /> : null}
      {has("payments.create") && !job.dealerId && (outstanding > 0 || ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED"].includes(job.status)) && (collection || ["DELIVERED", "WARRANTY_ACTIVE", "CLOSED"].includes(job.status)) ? (
        <ActionDialog
          command="createPayment"
          title={t("payments.record")}
          description={`${job.repairId ?? job.code} · ${job.customerName} · Total ₹${(job.finance.chargesTotalPaise / 100).toFixed(2)} · Received ₹${(job.finance.netPaidPaise / 100).toFixed(2)} · Balance ₹${(outstanding / 100).toFixed(2)}`}
          triggerLabel={outstanding > 0 ? `${t("payments.record")} · ₹${(outstanding / 100).toFixed(0)} due` : t("payments.record")}
          triggerVariant="outline"
          triggerTestId="action-payment"
          idempotent
          schema={S.createPaymentSchema}
          extra={{ serviceId: job.id }}
          success={t("job.toasts.payment")}
          initial={{ method: "cash", ...(outstanding > 0 ? { amountPaise: (outstanding / 100).toFixed(2) } : {}) }}
          fields={[
            { name: "amountPaise", label: t("paymentDesk.amountReceived"), type: "money", required: true },
            { name: "method", label: t("payments.method"), type: "select", required: true, options: PAYMENT_METHODS.map((m) => ({ value: m, label: t(`payments.methods.${m}`) })) },
            { name: "reference", label: t("paymentDesk.referenceOptional"), type: "text" },
            { name: "notes", label: t("common.notes"), type: "text" },
          ]}
        />
      ) : null}
      {has("payments.refund") && job.finance.netPaidPaise > 0 ? (
        <ActionDialog command="recordRefund" title={t("job.actions.refund")} triggerLabel={t("job.actions.refund")} triggerVariant="outline" idempotent schema={S.refundSchema} extra={{ serviceId: job.id }} success={t("job.toasts.refund")} fields={[
          { name: "amountPaise", label: t("payments.amount"), type: "money", required: true },
          { name: "method", label: t("payments.method"), type: "select", required: true, options: PAYMENT_METHODS.map((m) => ({ value: m, label: t(`payments.methods.${m}`) })) },
          { name: "reason", label: t("common.reason"), type: "text", required: true },
        ]} />
      ) : null}
      {has("invoices.create") && job.approvedEstimateId && !job.finance.invoiceId ? <CommandButton command="generateInvoice" input={{ serviceId: job.id }} label={t("job.actions.invoice")} success={t("job.toasts.invoice")} testId="action-invoice" /> : null}
      {has("invoices.create") ? (
        <Button asChild size="sm" variant="outline" data-testid="action-create-invoice">
          <Link
            href={`/${isAdmin ? "admin" : "staff"}/invoices/new?${new URLSearchParams({
              serviceId: job.id,
              customerName: job.customerName,
              customerPhone: job.customerPhone,
              brand: job.laptop.brand,
              model: job.laptop.model,
              item: problemSummary(job.problems, job.problemDescription) || `${job.laptop.brand} ${job.laptop.model} repair`,
              ...((job.finance.chargesTotalPaise || job.estimatedAmountPaise)
                ? { amount: ((job.finance.chargesTotalPaise || job.estimatedAmountPaise || 0) / 100).toFixed(2) }
                : {}),
            }).toString()}`}
          >
            <ReceiptIcon /> Create Invoice
          </Link>
        </Button>
      ) : null}
      {job.finance.invoiceId ? (
        <Button asChild size="sm" variant="outline">
          <a href={`/api/invoices/${job.finance.invoiceId}`} target="_blank" rel="noreferrer">
            <FileDownIcon /> {job.finance.invoiceCode}
          </a>
        </Button>
      ) : null}
      {has("services.update") && (collection || (s === "REJECTED" && job.readyAt)) ? (
        <ActionDialog command="completeServiceDelivery" title={t("job.actions.deliver")} description={outstanding > 0 && !job.dealerId ? `${t("delivery.balanceWarning")} Balance due: ₹${(outstanding / 100).toFixed(2)}` : undefined} triggerLabel={t("job.actions.deliver")} triggerTestId="action-deliver" schema={S.deliverySchema} extra={{ serviceId: job.id }} success={t("job.toasts.delivered")} fields={[
          { name: "collectedBy", label: t("delivery.collectedBy"), type: "text", required: true },
          { name: "handoverNote", label: t("delivery.note"), type: "text" },
          { name: "warrantyDays", label: t("delivery.warrantyDays"), type: "number" },
          ...(isAdmin ? [{ name: "overrideReason", label: t("delivery.override"), type: "text" as const, description: t("delivery.overrideHint") }] : []),
        ]} initial={{ collectedBy: job.customerName }} />
      ) : null}
      {has("services.update") ? (
        <ActionDialog command="addServiceTimelineEvent" title={t("job.actions.note")} triggerLabel={t("job.actions.note")} triggerVariant="ghost" schema={S.timelineNoteSchema} extra={{ serviceId: job.id, attachments: [] }} success={t("job.toasts.updated")} initial={{ visibility: "internal" }} fields={[
          { name: "note", label: t("common.notes"), type: "textarea", required: true },
          { name: "visibility", label: t("repair.visibility"), type: "select", required: true, options: [{ value: "customer", label: t("repair.visibleToCustomer") }, { value: "internal", label: t("repair.internalOnly") }] },
        ]} />
      ) : null}
      {has("services.update") ? <VoiceNoteDialog job={job} /> : null}
      {isAdmin ? (
        <ActionDialog command="deleteServiceJob" title={t("jobDelete.title")} description={t("jobDelete.body")} triggerLabel={t("jobDelete.button")} triggerVariant="ghost" triggerTestId="action-delete-job" schema={S.deleteServiceJobSchema} extra={{ serviceId: job.id }} success={t("jobDelete.done")} onDone={() => router.push("/admin/services")} fields={[{ name: "reason", label: t("common.reason"), type: "text", required: true }]} />
      ) : null}
      {has("services.update") || has("services.create") ? (
        <ActionDialog command="updateRepairIdentifiers" title={t("ids.title")} description={t("ids.hint")} triggerLabel={t("ids.button")} triggerVariant="ghost" triggerTestId="action-edit-ids" schema={S.updateRepairIdentifiersSchema} extra={{ serviceId: job.id }} success={t("ids.saved")} initial={{ repairId: job.repairId ?? "", laptopId: job.laptopId ?? "" }} fields={[
          { name: "repairId", label: t("ids.repairId"), type: "text", description: t("ids.repairIdHint") },
          { name: "laptopId", label: t("ids.laptopId"), type: "text", description: t("ids.laptopIdHint") },
          { name: "reason", label: t("common.reason"), type: "text", required: true },
        ]} />
      ) : null}
      {(has("services.update") || has("services.create")) && job.laptopId ? (
        <ActionDialog command="updateRepairIdentifiers" title={t("ids.removeLaptopTitle", { id: job.laptopId })} description={t("ids.removeLaptopHint")} triggerLabel={t("ids.removeLaptop")} triggerVariant="ghost" triggerTestId="action-remove-laptop-id" schema={S.updateRepairIdentifiersSchema} extra={{ serviceId: job.id, laptopId: "" }} success={t("ids.laptopRemoved")} fields={[
          { name: "reason", label: t("common.reason"), type: "text", required: true },
        ]} />
      ) : null}
      {has("services.update") ? <UpdateStatusButton job={job} /> : null}
    </div>
  );
}

function DecisionOnBehalf({ job }: { job: Job }) {
  const { t } = useI18n();
  const est = useLiveDoc<EstimateDoc>(job.currentEstimateId ? `estimates/${job.currentEstimateId}` : null, [job.currentEstimateId]);
  if (!est.data) return null;
  return (
    <ActionDialog command="recordCustomerApproval" title={t("job.actions.decision")} description={t("estimate.decisionHint", { code: est.data.code, version: est.data.version })} triggerLabel={t("job.actions.decision")} triggerVariant="outline" schema={S.estimateDecisionSchema} extra={{ estimateId: est.data.id, version: est.data.version }} success={t("job.toasts.decision")} fields={[
      { name: "decision", label: t("estimate.decision"), type: "select", required: true, options: [{ value: "approve", label: t("estimate.approve") }, { value: "reject", label: t("estimate.reject") }] },
      { name: "channel", label: t("estimate.channel"), type: "select", required: true, options: ["in_person", "phone", "whatsapp"].map((c) => ({ value: c, label: t(`estimate.channels.${c}` as TranslationKey) })) },
      { name: "note", label: t("common.notes"), type: "text" },
    ]} />
  );
}

/* -------------------------------- workspace -------------------------------- */

export function JobWorkspace({ serviceId, backHref }: { serviceId: string; backHref: string }) {
  const { t, locale } = useI18n();
  const { has, profile } = usePerms();
  const ready = !!profile;
  const [approvalLink, setApprovalLink] = useState<{ path: string; expiresAt?: string | null } | null>(null);
  const job = useLiveDoc<ServiceJobDoc>(ready ? `serviceJobs/${serviceId}` : null, [ready, serviceId]);
  const timeline = useLiveCollection<TimelineEvent>(ready ? `serviceJobs/${serviceId}/timeline` : null, [orderBy("at", "asc")], [ready, serviceId]);
  const intake = useLiveDoc<IntakeDoc>(ready ? `serviceIntake/${serviceId}` : null, [ready, serviceId]);
  const diagnoses = useLiveCollection<DiagnosisDoc>(ready && has("services.view") ? "diagnoses" : null, [where("serviceId", "==", serviceId), orderBy("createdAt", "desc")], [ready, serviceId]);
  const estimates = useLiveCollection<EstimateDoc>(ready && has("services.view") ? "estimates" : null, [where("serviceId", "==", serviceId), orderBy("version", "desc")], [ready, serviceId]);
  const payments = useLiveCollection<PaymentDoc>(ready && has("payments.view") ? "payments" : null, [where("serviceId", "==", serviceId), orderBy("createdAt", "asc")], [ready, serviceId]);
  const notes = useLiveCollection<{ note: string; actor: { name: string }; at?: { toDate(): Date } }>(ready && has("services.view") ? `serviceJobs/${serviceId}/internalNotes` : null, [orderBy("at", "desc")], [ready, serviceId]);
  const staff = useStaffProfiles<StaffProfile>(ready && has("services.assign") ? "staffProfiles" : null, [], [ready]);
  const items = useLiveCollection<InventoryItemDoc>(ready && has("inventory.view") ? "inventoryItems" : null, [where("active", "==", true)], [ready]);
  const settings = useLiveDoc<BusinessSettingsDoc>(ready ? "businessSettings/main" : null, [ready]);
  const gstBps = settings.data?.tax?.gstRateBps ?? 1800;
  const visibleTimeline = useMemo(() => timeline.data ?? [], [timeline.data]);

  if (job.status === "loading" || !ready) return <PageContainer><LoadingSkeleton variant="page" /></PageContainer>;
  if (job.status === "error" || !job.data) {
    return (
      <PageContainer>
        <Card><ErrorState title={t("errors.recordNotFoundTitle")} description={t("errors.recordNotFoundDescription")} /></Card>
      </PageContainer>
    );
  }
  const j = job.data as Job;
  const canManageApprovalLinks = !j.dealerId && (has("estimates.create") || has("estimates.approve"));

  return (
    <PageContainer>
      <Button asChild variant="ghost" size="sm" className="-ml-2 self-start">
        <Link href={backHref}><ArrowLeftIcon /> {t("common.back")}</Link>
      </Button>
      <Card className="animate-card-enter p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-semibold tracking-tight" data-testid="job-code">{j.code}</h1>
              {j.repairId ? (
                <Badge tone="outline" className="font-mono text-xs" data-testid="job-repair-id">
                  {j.repairId}
                </Badge>
              ) : null}
              {j.laptopId ? (
                <Badge tone="info" className="font-mono text-xs" data-testid="job-laptop-id">
                  {t("ids.laptopShort")} {j.laptopId}
                </Badge>
              ) : null}
              <span data-testid="job-status"><ServiceStatusBadge status={j.status} /></span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span>{j.laptop.brand} {j.laptop.model} · <strong className="font-medium text-foreground">{j.customerName}</strong></span>
              <JobCustomerContact job={j} />
              {j.dealerName ? <span>· {t("job.viaDealer", { dealer: j.dealerName })}</span> : null}
            </div>
            <p className="text-xs text-muted-foreground">
              {t("job.technician")}: {j.assignedTechnicianName ?? t("job.unassigned")} · {t(`sources.${j.source.type}`)} {j.source.refCode ?? ""} ·{" "}
              <span data-testid="job-eta">
                {t("job.estimatedDelivery")}:{" "}
                <span className="font-medium text-foreground">
                  {j.estimatedDeliveryAt ? formatDate(j.estimatedDeliveryAt.toDate(), locale) : t("job.noEta")}
                </span>
              </span>
              {j.estimatedAmountPaise ? (
                <>
                  {" · "}
                  {t("job.estimatedAmount")}: <span className="font-medium text-foreground"><Money paise={j.estimatedAmountPaise} /></span>
                </>
              ) : null}
              {j.finance?.chargesTotalPaise > 0 ? (
                <>
                  {" · "}
                  {j.finance.chargesTotalPaise > j.finance.netPaidPaise ? (
                    <span className="font-semibold text-warning">Balance due: <Money paise={j.finance.chargesTotalPaise - j.finance.netPaidPaise} /></span>
                  ) : (
                    <span className="font-semibold text-success">Paid</span>
                  )}
                </>
              ) : null}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <WhatsAppButton job={j} serviceId={j.id} size="default" />
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="job-problems">
          {(j.problems ?? []).map((k) => (
            <span key={k} className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary">{problemLabel(k)}</span>
          ))}
          {j.problemDescription ? <span className="text-sm text-muted-foreground">{j.problemDescription}</span> : null}
        </div>
        <div className="mt-5">
          <CustomerStatusSteps status={j.status} holdFromStatus={j.holdFromStatus ?? null} />
        </div>
        <div className="mt-4 border-t border-border pt-4">
          <JobActions job={j} staff={staff.data ?? []} items={items.data ?? []} gstBps={gstBps} onApprovalLink={setApprovalLink} />
        </div>
      </Card>
      <Tabs defaultValue="timeline">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="timeline">{t("job.tabs.timeline")}</TabsTrigger>
          <TabsTrigger value="photos" data-testid="tab-photos">{t("photos.tab")}{j.photoCount ? ` (${j.photoCount})` : ""}</TabsTrigger>
          <TabsTrigger value="intake">{t("job.tabs.intake")}</TabsTrigger>
          <TabsTrigger value="diagnosis">{t("job.tabs.diagnosis")}</TabsTrigger>
          <TabsTrigger value="estimates">{t("job.tabs.estimates")}</TabsTrigger>
          {has("payments.view") ? <TabsTrigger value="payments">{t("job.tabs.payments")}</TabsTrigger> : null}
          <TabsTrigger value="notes">{t("job.tabs.notes")}</TabsTrigger>
        </TabsList>
        <TabsContent value="timeline" className="mt-4">
          <Card><CardContent><Timeline events={visibleTimeline} /></CardContent></Card>
        </TabsContent>
        <TabsContent value="photos" className="mt-4">
          <RepairPhotos serviceId={j.id} canAdd={has("services.update") || has("services.create")} />
        </TabsContent>
        <TabsContent value="intake" className="mt-4">
          <Card>
            <CardContent>
              {intake.data ? (
                <>
                <DetailList items={[
                  { label: t("intake.device"), value: t(`intake.conditions.${intake.data.deviceCondition}` as TranslationKey) },
                  { label: t("intake.screen"), value: t(`intake.conditions.${intake.data.screenCondition}` as TranslationKey) },
                  { label: t("intake.body"), value: t(`intake.conditions.${intake.data.bodyCondition}` as TranslationKey) },
                  { label: t("intake.keyboard"), value: t(`intake.conditions.${intake.data.keyboardCondition}` as TranslationKey) },
                  { label: t("intake.power"), value: t(`intake.powerOptions.${intake.data.powerCondition}` as TranslationKey) },
                  { label: t("intake.visibleDamage"), value: intake.data.visibleDamage ?? "—" },
                  { label: t("intake.accessories"), value: [intake.data.chargerReceived && t("intake.charger"), intake.data.bagReceived && t("intake.bag"), intake.data.otherAccessories].filter(Boolean).join(", ") || "—" },
                  { label: t("intake.water"), value: intake.data.waterDamageIndicators ? t("common.yes") : t("common.no") },
                  { label: t("intake.reportedIssue"), value: intake.data.customerReportedIssue },
                  { label: t("intake.receivedBy"), value: `${intake.data.receivedBy} · ${intake.data.receivedAt ? formatDateTime(intake.data.receivedAt.toDate(), locale) : ""}` },
                ]} />
                {intake.data.photos?.length ? (
                  <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {intake.data.photos.map((src) => (
                      <a key={src} href={src} target="_blank" rel="noreferrer" className="overflow-hidden rounded-lg border border-border">
                        {/* eslint-disable-next-line @next/next/no-img-element -- intake photo (private URLs are served via /api/media) */}
                        <img src={src} alt={t("intake.photos")} loading="lazy" className="img-zoom-hover aspect-square w-full object-cover" />
                      </a>
                    ))}
                  </div>
                ) : null}
                </>
              ) : (
                <EmptyState size="compact" icon={ClipboardIcon} title={t("intake.pending")} />
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="diagnosis" className="mt-4 space-y-3">
          {(diagnoses.data ?? []).length === 0 ? <Card><EmptyState size="compact" icon={ClipboardIcon} title={t("diagnosis.none")} /></Card> : null}
          {(diagnoses.data ?? []).map((d) => (
            <Card key={d.id}><CardContent><DetailList items={[
              { label: t("diagnosis.findings"), value: d.inspectionFindings },
              { label: t("diagnosis.rootCause"), value: d.rootCause },
              { label: t("diagnosis.recommended"), value: d.recommendedRepair },
              { label: t("diagnosis.labour"), value: <Money paise={d.estimatedLabourPaise} /> },
              { label: t("diagnosis.hours"), value: d.estimatedHours },
              { label: t("diagnosis.risks"), value: d.riskNotes ?? "—" },
              { label: t("job.technician"), value: `${d.technicianName} · ${d.createdAt ? formatDateTime(d.createdAt.toDate(), locale) : ""}` },
            ]} /></CardContent></Card>
          ))}
        </TabsContent>
        <TabsContent value="estimates" className="mt-4 space-y-3">
          {(estimates.data ?? []).length === 0 ? <Card><EmptyState size="compact" icon={ClipboardIcon} title={t("estimate.none")} /></Card> : null}
          {(estimates.data ?? []).map((e) => {
            const isCurrentPending = e.status === "PUBLISHED" && j.currentEstimateId === e.id && j.status === "AWAITING_CUSTOMER_APPROVAL";
            const actions =
              canManageApprovalLinks && isCurrentPending ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/35 px-3 py-2.5">
                  <div className="text-xs text-muted-foreground">
                    {e.activeApprovalTokenHash ? (
                      <span className="font-medium text-foreground">
                        {t("estimate.approvalLinkActive")}
                        {e.approvalTokenExpiresAt
                          ? ` · ${t("estimate.approvalLinkExpires", { date: formatDateTime(e.approvalTokenExpiresAt.toDate(), locale) })}`
                          : ""}
                      </span>
                    ) : (
                      <span>{t("estimate.approvalLinkRevoked")}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <CommandButton
                      command="issueEstimateApprovalToken"
                      input={{ estimateId: e.id }}
                      label={<><Link2Icon className="size-3.5" /> {t("estimate.generateApprovalLink")}</>}
                      variant="outline"
                      success={t("estimate.approvalLinkActive")}
                      testId="issue-approval-link"
                      onDone={(d: { approvalPath: string; expiresAt?: string | null }) =>
                        setApprovalLink({ path: d.approvalPath, expiresAt: d.expiresAt ?? null })
                      }
                    />
                    {e.activeApprovalTokenHash ? (
                      <CommandButton
                        command="revokeEstimateApprovalToken"
                        input={{ estimateId: e.id }}
                        label={<><ShieldOffIcon className="size-3.5" /> {t("estimate.revokeApprovalLink")}</>}
                        variant="ghost"
                        success={t("estimate.approvalLinkRevoked")}
                        testId="revoke-approval-link"
                      />
                    ) : null}
                  </div>
                </div>
              ) : null;
            return <EstimateCard key={e.id} estimate={e} actions={actions} />;
          })}
        </TabsContent>
        {has("payments.view") ? (
          <TabsContent value="payments" className="mt-4">
            <Card><CardContent>
              {(payments.data ?? []).length === 0 ? <EmptyState size="compact" icon={ClipboardIcon} title={t("payments.none")} /> : (
                <ul className="divide-y divide-border">
                  {(payments.data ?? []).map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div>
                        <p className="font-mono text-xs">{p.code} · {t(`payments.types.${p.type}`)}{p.reversed ? ` · ${t("payments.reversed")}` : ""}</p>
                        <p className="text-xs text-muted-foreground">{t(`payments.methods.${p.method}`)} · {p.reference ?? "—"} · {p.receivedBy?.name} · {p.createdAt ? formatDateTime(p.createdAt.toDate(), locale) : ""}</p>
                      </div>
                      <Money paise={p.type === "PAYMENT" ? p.amountPaise : -p.amountPaise} className={p.type === "PAYMENT" ? "font-semibold tabular-nums" : "font-semibold tabular-nums text-destructive"} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent></Card>
          </TabsContent>
        ) : null}
        <TabsContent value="notes" className="mt-4">
          <Card>
            <CardHeader className="pb-0"><CardTitle>{t("job.internalNotes")}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <ActionDialog command="addInternalNote" title={t("job.addInternalNote")} triggerLabel={t("job.addInternalNote")} triggerVariant="outline" schema={S.internalNoteSchema} extra={{ serviceId: j.id }} success={t("job.toasts.updated")} fields={[{ name: "note", label: t("common.notes"), type: "textarea", required: true }]} />
              {(notes.data ?? []).map((n) => (
                <div key={n.id} className="rounded-lg bg-muted/60 p-3 text-[13px]">
                  <p className="whitespace-pre-line">{n.note}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{n.actor?.name} · {n.at ? formatDateTime(n.at.toDate(), locale) : ""}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      <ApprovalLinkDialog link={approvalLink} onClose={() => setApprovalLink(null)} />
    </PageContainer>
  );
}

export function EstimateCard({ estimate: e, actions }: { estimate: EstimateDoc & { id: string }; actions?: React.ReactNode }) {
  const { t, locale } = useI18n();
  return (
    <Card data-testid="estimate-card" className={e.status === "PUBLISHED" ? "border-primary/40 ring-1 ring-primary/15" : undefined}>
      <CardHeader>
        <div>
          <CardTitle className="font-mono">{e.code} · v{e.version}</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">{t("estimate.validUntil")}: {e.validUntil}{e.decision ? ` · ${e.decision.by.name} (${e.decision.channel}) ${e.decision.at ? formatDateTime(e.decision.at.toDate(), locale) : ""}` : ""}</p>
        </div>
        <EstimateStatusBadge status={e.status} />
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <tbody>
              {e.lines.map((l, i) => (
                <tr key={i} className="border-b border-border last:border-0">
                  <td className="py-2 pr-3">{l.description} <span className="text-xs text-muted-foreground">({t(`estimate.lineTypes.${l.type}`)})</span></td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap text-muted-foreground tabular-nums">{l.quantity} × <Money paise={l.unitPricePaise} /></td>
                  <td className="py-2 text-right font-medium whitespace-nowrap tabular-nums"><Money paise={l.quantity * l.unitPricePaise} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="ml-auto grid max-w-xs grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg bg-muted/40 p-3 text-sm">
          <dt className="text-muted-foreground">{t("estimate.subtotal")}</dt><dd className="text-right tabular-nums"><Money paise={e.subtotalPaise} /></dd>
          {e.discountPaise ? (<><dt className="text-muted-foreground">{t("estimate.discount")}</dt><dd className="text-right tabular-nums">−<Money paise={e.discountPaise} /></dd></>) : null}
          <dt className="text-muted-foreground">{t("estimate.tax", { rate: (e.taxRateBps / 100).toFixed(0) })}</dt><dd className="text-right tabular-nums"><Money paise={e.taxPaise} /></dd>
          <dt className="border-t border-border pt-1 font-semibold">{t("estimate.total")}</dt><dd className="border-t border-border pt-1 text-right font-semibold tabular-nums"><Money paise={e.totalPaise} /></dd>
        </dl>
        {e.notes ? <p className="text-xs text-muted-foreground">{e.notes}</p> : null}
        {actions}
      </CardContent>
    </Card>
  );
}

/** "Update status": the four customer-facing statuses, same for admin and staff. */
function UpdateStatusButton({ job }: { job: ServiceJobDoc & { id: string } }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} data-testid="action-status">{t("job.actions.status")}</Button>
      {open ? <CustomerStatusDialog job={job} open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}
