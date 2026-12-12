"use client";

import type { AttendanceDoc, AttendanceStatusOverride, StaffProfile } from "@lsc/shared-types";
import { attendanceAbsentSchema, attendanceCorrectionSchema } from "@lsc/validation";
import { HistoryIcon, Loader2Icon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCommand } from "@/hooks/use-command";
import { useI18n } from "@/lib/i18n/provider";
import { formatDateTime, formatDurationMinutes, formatIstHHMM, formatIstTime } from "@/lib/utils/format";

type StatusChoice = "auto" | AttendanceStatusOverride;

function formatSnapshotSummary(
  snap: { checkInAt: string | null; checkOutAt: string | null; workedMinutes: number; statusOverride: string | null } | null,
): string {
  if (!snap) return "No prior record";
  if (snap.statusOverride === "absent") return "Absent";
  const inLabel = snap.checkInAt ? formatIstTime(new Date(snap.checkInAt)) : "—";
  const outLabel = snap.checkOutAt ? formatIstTime(new Date(snap.checkOutAt)) : "—";
  const dur = snap.workedMinutes > 0 ? ` (${formatDurationMinutes(snap.workedMinutes)})` : "";
  const statusTag = snap.statusOverride ? ` · ${snap.statusOverride === "half_day" ? "Half day" : "Present"}` : "";
  return `${inLabel} – ${outLabel}${dur}${statusTag}`;
}

export interface CorrectAttendanceDialogProps {
  staffOptions: (StaffProfile & { id: string })[];
  defaultStaffId?: string;
  defaultDate: string;
  record?: AttendanceDoc | null;
  triggerLabel: ReactNode;
  triggerVariant?: ButtonProps["variant"];
  triggerSize?: ButtonProps["size"];
  triggerClassName?: string;
  triggerTestId?: string;
}

/** Admin-only dialog to correct check-in/out times, override status (Present / Half Day / Absent), and inspect audit history. */
export function CorrectAttendanceDialog({
  staffOptions,
  defaultStaffId,
  defaultDate,
  record,
  triggerLabel,
  triggerVariant = "outline",
  triggerSize = "default",
  triggerClassName,
  triggerTestId,
}: CorrectAttendanceDialogProps) {
  const { t, locale } = useI18n();
  const { run, pending } = useCommand("correctAttendance", { success: t("common.saved") });
  const [open, setOpen] = useState(false);

  const [staffId, setStaffId] = useState(defaultStaffId ?? record?.staffId ?? "");
  const [date, setDate] = useState(record?.date ?? defaultDate);
  const [statusOverride, setStatusOverride] = useState<StatusChoice>(record?.statusOverride ?? "auto");
  const [checkIn, setCheckIn] = useState<string>(() => formatIstHHMM(record?.checkInAt) ?? "");
  const [checkOut, setCheckOut] = useState<string>(() => formatIstHHMM(record?.checkOutAt) ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setStaffId(defaultStaffId ?? record?.staffId ?? "");
    setDate(record?.date ?? defaultDate);
    setStatusOverride(record?.statusOverride ?? "auto");
    setCheckIn(formatIstHHMM(record?.checkInAt) ?? "");
    setCheckOut(formatIstHHMM(record?.checkOutAt) ?? "");
    setReason("");
    setError(null);
  };

  const isAbsent = statusOverride === "absent";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const payload = {
      staffId,
      date,
      statusOverride,
      checkIn: isAbsent ? undefined : checkIn.trim() || undefined,
      checkOut: isAbsent ? undefined : checkOut.trim() || undefined,
      reason: reason.trim(),
    };
    const parsed = attendanceCorrectionSchema.safeParse(payload);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      if (first?.path[0] === "staffId") setError("Select a staff member.");
      else if (first?.path[0] === "checkIn") setError("Enter a valid check-in time.");
      else if (first?.path[0] === "checkOut") setError("Check-out time must be later than check-in time.");
      else if (first?.path[0] === "reason") setError("Enter a correction reason (at least 5 characters).");
      else setError("Please verify all attendance fields before saving.");
      return;
    }
    const res = await run(parsed.data);
    if (res.ok) {
      setOpen(false);
    } else {
      setError(res.error.message || "Could not save attendance correction.");
    }
  };

  const history = record?.correctionHistory ?? [];
  const orig = record?.originalRecord ?? null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) resetForm();
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size={triggerSize} className={triggerClassName} data-testid={triggerTestId}>
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto" closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>Correct Attendance</DialogTitle>
          <DialogDescription>
            Fix missed check-ins, missed check-outs, shift times, or status. Original records are preserved in the audit trail.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="corr-staff">Staff member</Label>
              <Select value={staffId} onValueChange={setStaffId} disabled={Boolean(defaultStaffId)}>
                <SelectTrigger id="corr-staff" data-testid="corr-staff">
                  <SelectValue placeholder="Select staff" />
                </SelectTrigger>
                <SelectContent>
                  {staffOptions.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.status === "active" ? s.name : `${s.name} (${s.status})`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="corr-date">Date</Label>
              <Input
                id="corr-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                data-testid="corr-date"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="corr-status">Attendance status</Label>
            <Select value={statusOverride} onValueChange={(v) => setStatusOverride(v as StatusChoice)}>
              <SelectTrigger id="corr-status" data-testid="corr-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Auto (calculate from working hours &amp; policy)</SelectItem>
                <SelectItem value="present">Present (full day override)</SelectItem>
                <SelectItem value="half_day">Half Day (override)</SelectItem>
                <SelectItem value="absent">Absent (override)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {!isAbsent ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="corr-checkin">Check-in time</Label>
                <Input
                  id="corr-checkin"
                  type="time"
                  value={checkIn}
                  onChange={(e) => setCheckIn(e.target.value)}
                  required
                  data-testid="corr-checkin"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="corr-checkout">Check-out time (optional)</Label>
                <Input
                  id="corr-checkout"
                  type="time"
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                  data-testid="corr-checkout"
                />
              </div>
            </div>
          ) : (
            <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              Marking absent clears active shift hours for this day while preserving any original check-in record in audit history.
            </p>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="corr-reason">Correction reason</Label>
            <Input
              id="corr-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Missed check-out at 8:30 PM, or arrived late due to field visit"
              required
              minLength={5}
              maxLength={300}
              data-testid="corr-reason"
            />
          </div>

          {error ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          ) : null}

          {record && (orig || history.length > 0) ? (
            <div className="space-y-2 rounded-lg border border-border bg-muted/25 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-foreground">
                <HistoryIcon className="size-3.5 text-muted-foreground" /> Audit History
              </p>
              {orig ? (
                <p className="text-muted-foreground tabular-nums">
                  <span className="font-medium text-foreground">Original record:</span>{" "}
                  {orig.checkInAt ? `${formatIstTime(orig.checkInAt)} – ${formatIstTime(orig.checkOutAt)}` : "No original check-in"}
                  {orig.workedMinutes > 0 ? ` (${formatDurationMinutes(orig.workedMinutes)})` : ""}
                </p>
              ) : null}
              {history.length > 0 ? (
                <ul className="space-y-1.5 border-t border-border/60 pt-2">
                  {[...history].reverse().map((h, idx) => (
                    <li key={`${h.correctedAt}-${idx}`} className="space-y-0.5 text-muted-foreground">
                      <p className="font-medium text-foreground">
                        {h.correctedByName} ·{" "}
                        <span className="font-normal text-muted-foreground tabular-nums">
                          {formatDateTime(new Date(h.correctedAt), locale)}
                        </span>
                      </p>
                      <p className="tabular-nums">
                        {formatSnapshotSummary(h.before)} → {formatSnapshotSummary(h.after)}
                      </p>
                      <p>Reason: {h.reason}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending} className="w-full sm:w-auto">
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending} className="w-full sm:w-auto" data-testid="corr-submit">
              {pending ? <Loader2Icon className="animate-spin" /> : null} Save Correction
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export interface MarkAbsentDialogProps {
  staffId: string;
  staffName: string;
  date: string;
  triggerLabel?: ReactNode;
  triggerVariant?: ButtonProps["variant"];
  triggerSize?: ButtonProps["size"];
  triggerClassName?: string;
  triggerTestId?: string;
}

/** Admin-only dialog to mark any staff member absent for a day without deleting their original record. */
export function MarkAbsentDialog({
  staffId,
  staffName,
  date,
  triggerLabel = "Mark Absent",
  triggerVariant = "ghost",
  triggerSize = "sm",
  triggerClassName,
  triggerTestId,
}: MarkAbsentDialogProps) {
  const { t } = useI18n();
  const { run, pending } = useCommand("markAttendanceAbsent", { success: t("common.saved") });
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = attendanceAbsentSchema.safeParse({ staffId, date, reason: reason.trim() });
    if (!parsed.success) {
      setError("Enter a reason (at least 5 characters).");
      return;
    }
    const res = await run(parsed.data);
    if (res.ok) {
      setReason("");
      setOpen(false);
    } else {
      setError(res.error.message || "Could not mark attendance absent.");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setReason("");
          setError(null);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size={triggerSize} className={triggerClassName} data-testid={triggerTestId}>
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md" closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>Mark Absent — {staffName}</DialogTitle>
          <DialogDescription>
            Marks {staffName} absent on {date}. Any existing check-in record is preserved in the audit history and never deleted.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`absent-reason-${staffId}`}>Reason</Label>
            <Input
              id={`absent-reason-${staffId}`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Did not come to shop; auto check-in recorded"
              required
              minLength={5}
              maxLength={300}
              data-testid="mark-absent-reason"
            />
          </div>
          {error ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending} className="w-full sm:w-auto">
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={pending} className="w-full sm:w-auto" data-testid="mark-absent-submit">
              {pending ? <Loader2Icon className="animate-spin" /> : null} Confirm Absent
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
