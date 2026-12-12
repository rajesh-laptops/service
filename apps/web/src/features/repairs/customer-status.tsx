"use client";

import { CUSTOMER_STATUSES, CUSTOMER_STATUS_LABEL, customerStatusOf, customerStepOf, type CustomerStatus } from "@lsc/business-rules";
import type { ServiceStatus } from "@lsc/constants";
import { CheckIcon, ClipboardListIcon, InboxIcon, Loader2Icon, PackageCheckIcon, PauseCircleIcon, WrenchIcon, XCircleIcon, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import { runCommand } from "@/lib/api/client";
import { cn } from "@/lib/utils";

export const CUSTOMER_STATUS_ICON: Record<CustomerStatus, LucideIcon> = { received: InboxIcon, estimation: ClipboardListIcon, repaired: WrenchIcon, delivered: PackageCheckIcon };
export const CUSTOMER_STATUS_HINT: Record<CustomerStatus, string> = {
  received: "Laptop received at the shop",
  estimation: "Checked; estimate shared / repair under way",
  repaired: "Repaired and ready to collect",
  delivered: "Handed back to the customer",
};

/** Customer-facing status badge (one of the four, or On hold / Cancelled). */
export function CustomerStatusBadge({ status, className }: { status: ServiceStatus; className?: string }) {
  const s = customerStatusOf(status);
  const label = s === "on_hold" ? "On hold" : s === "cancelled" ? "Cancelled" : CUSTOMER_STATUS_LABEL[s];
  const tone = s === "cancelled" ? "bg-destructive-soft text-destructive-soft-foreground" : s === "on_hold" ? "bg-warning-soft text-warning-soft-foreground" : s === "delivered" ? "bg-success-soft text-success-soft-foreground" : s === "repaired" ? "bg-success-soft text-success-soft-foreground" : "bg-primary-soft text-primary-soft-foreground";
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", tone, className)} data-testid="customer-status-badge">{label}</span>;
}

/** Four-step progress (Received → Estimation → Repaired → Delivered). */
export function CustomerStatusSteps({ status, holdFromStatus, compact = false }: { status: ServiceStatus; holdFromStatus?: ServiceStatus | null; compact?: boolean }) {
  const step = customerStepOf(status, holdFromStatus);
  const idx = step ? CUSTOMER_STATUSES.indexOf(step) : -1;
  const s = customerStatusOf(status);
  return (
    <div className="space-y-2" data-testid="customer-status-steps" data-step={step ?? "cancelled"}>
      {s === "on_hold" || s === "cancelled" ? (
        <p className={cn("flex items-center gap-1.5 text-xs font-medium", s === "cancelled" ? "text-destructive" : "text-warning")}>
          {s === "cancelled" ? <XCircleIcon className="size-3.5" /> : <PauseCircleIcon className="size-3.5" />}
          {s === "cancelled" ? "This repair was cancelled" : "On hold — we'll continue shortly"}
        </p>
      ) : null}
      <ol className="flex items-start">
        {CUSTOMER_STATUSES.map((c, i) => {
          const done = idx >= 0 && i < idx;
          const current = i === idx;
          const Icon = CUSTOMER_STATUS_ICON[c];
          return (
            <li key={c} className="flex min-w-0 flex-1 flex-col items-center text-center" aria-current={current ? "step" : undefined}>
              <div className="flex w-full items-center">
                <span className={cn("h-0.5 flex-1", i === 0 ? "bg-transparent" : done || current ? "bg-primary" : "bg-border")} />
                <span className={cn("flex shrink-0 items-center justify-center rounded-full border-2 transition-colors", compact ? "size-7" : "size-9", done ? "border-primary bg-primary text-primary-foreground" : current ? "border-primary bg-primary-soft text-primary" : "border-border bg-card text-muted-foreground")}>
                  {done ? <CheckIcon className="size-4" /> : <Icon className="size-4" />}
                </span>
                <span className={cn("h-0.5 flex-1", i === CUSTOMER_STATUSES.length - 1 ? "bg-transparent" : done ? "bg-primary" : "bg-border")} />
              </div>
              <span className={cn("mt-1.5 text-xs", current ? "font-semibold text-foreground" : "text-muted-foreground")}>{CUSTOMER_STATUS_LABEL[c]}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export interface CustomerStatusJob {
  id: string;
  repairId?: string | null;
  code: string;
  customerName: string;
  status: ServiceStatus;
  holdFromStatus?: ServiceStatus | null;
  estimatedAmountPaise?: number | null;
  finance?: { chargesTotalPaise?: number; netPaidPaise?: number } | null;
}

function CustomerStatusForm({
  job,
  onClose,
  onChanged,
  onBusyChange,
}: {
  job: CustomerStatusJob;
  onClose: () => void;
  onChanged?: (s: { status: ServiceStatus; customerStatus: CustomerStatus }) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const current = job.status === "ON_HOLD" ? null : customerStepOf(job.status);
  const currentIdx = current ? CUSTOMER_STATUSES.indexOf(current) : -1;
  const [choice, setChoice] = useState<CustomerStatus | null>(null);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState(() => (job.estimatedAmountPaise ? String(job.estimatedAmountPaise / 100) : ""));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const due = (job.finance?.chargesTotalPaise ?? 0) - (job.finance?.netPaidPaise ?? 0);

  const save = async () => {
    if (!choice) return;
    const rawAmount = amount.trim();
    let amountPaise: number | undefined;
    if (choice === "estimation" && rawAmount) {
      if (!/^\d+(\.\d{1,2})?$/.test(rawAmount)) return toast.error("Enter a valid estimate amount (up to 2 decimal places).");
      amountPaise = Math.round(Number(rawAmount) * 100);
      if (!Number.isFinite(amountPaise) || amountPaise < 0) return toast.error("Enter a valid estimate amount.");
    }
    setBusy(true);
    onBusyChange(true);
    const res = await runCommand<{ status: ServiceStatus; customerStatus: CustomerStatus; changed: boolean }>("setCustomerStatus", {
      serviceId: job.id,
      status: choice,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(choice === "estimation" && amountPaise !== undefined ? { estimatedAmountPaise: amountPaise } : {}),
      ...(choice === "delivered" && reason.trim() ? { overrideReason: reason.trim() } : {}),
    });
    setBusy(false);
    onBusyChange(false);
    if (!res.ok) return toast.error(res.error.message);
    if (!res.data.changed) {
      toast.info(`Already “${CUSTOMER_STATUS_LABEL[choice]}”. Nothing changed.`);
      onClose();
      return;
    }
    toast.success(`Status updated: ${CUSTOMER_STATUS_LABEL[choice]}`);
    onClose();
    onChanged?.({ status: res.data.status, customerStatus: res.data.customerStatus });
  };

  return (
    <>
      <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="New status" data-testid="customer-status-options">
        {CUSTOMER_STATUSES.map((c, i) => {
          const Icon = CUSTOMER_STATUS_ICON[c];
          const isCurrent = c === current;
          const past = currentIdx >= 0 && i < currentIdx;
          const locked = past && !isAdmin;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={choice === c}
              disabled={locked || busy}
              onClick={() => setChoice(c)}
              data-testid={`customer-status-${c}`}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                choice === c ? "border-primary bg-primary-soft/60 ring-2 ring-primary/25" : isCurrent ? "border-primary/40 bg-primary-soft/30" : "border-border hover:border-primary/50 hover:bg-muted/50",
              )}
            >
              <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", past || isCurrent ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                {past ? <CheckIcon className="size-4" /> : <Icon className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{CUSTOMER_STATUS_LABEL[c]}</span>
                <span className="block text-xs text-muted-foreground">{CUSTOMER_STATUS_HINT[c]}</span>
              </span>
              {isCurrent ? <span className="text-xs font-medium text-primary">Current</span> : past && isAdmin ? <span className="text-xs text-muted-foreground">Move back</span> : null}
            </button>
          );
        })}
      </div>
      {choice === "estimation" ? (
        <label className="grid grid-cols-1 gap-1.5 text-sm">
          <span className="font-medium">Estimate amount (₹, optional)</span>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 2500" data-testid="customer-status-amount" />
        </label>
      ) : null}
      {choice === "delivered" && due > 0 ? (
        isAdmin ? (
          <label className="grid grid-cols-1 gap-1.5 text-sm">
            <span className="font-medium text-warning-foreground">₹{(due / 100).toLocaleString("en-IN")} is still due — reason to deliver anyway</span>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. Customer will pay by UPI tomorrow" data-testid="customer-status-reason" />
          </label>
        ) : (
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground">₹{(due / 100).toLocaleString("en-IN")} is still due. Record the payment first, or ask an admin.</p>
        )
      ) : null}
      {choice ? (
        <label className="grid grid-cols-1 gap-1.5 text-sm">
          <span className="font-medium">Note for the customer (optional)</span>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} />
        </label>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button onClick={() => void save()} disabled={!choice || busy || (choice === "delivered" && due > 0 && !isAdmin)} data-testid="customer-status-save">
          {busy ? <Loader2Icon className="animate-spin" /> : null} Save
        </Button>
      </div>
    </>
  );
}

/**
 * "Update status" — the same four choices for admin and staff. Saves to Firestore through
 * setCustomerStatus (history keeps every internal step with time and staff name).
 */
export function CustomerStatusDialog({ job, open, onOpenChange, onChanged }: { job: CustomerStatusJob; open: boolean; onOpenChange: (o: boolean) => void; onChanged?: (s: { status: ServiceStatus; customerStatus: CustomerStatus }) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent closeLabel="Close">
        <DialogHeader>
          <DialogTitle>Update status</DialogTitle>
          <DialogDescription>{job.repairId ?? job.code} · {job.customerName}</DialogDescription>
        </DialogHeader>
        {open ? (
          <CustomerStatusForm
            key={`${job.id}-${job.status}-${job.estimatedAmountPaise ?? ""}`}
            job={job}
            onClose={() => onOpenChange(false)}
            onChanged={onChanged}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
