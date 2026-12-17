"use client";

import { evaluateDay, formatClock12, holidayOn, onApprovedLeave, weekdayOf } from "@lsc/business-rules";
import { DEALER_TXN_TYPES, DEFAULT_STAFF_PERMISSIONS, PERMISSIONS, STAFF_ALWAYS_PERMISSIONS, STAFF_DESIGNATIONS, SUBMISSION_STATUSES, type Permission } from "@lsc/constants";
import type { AttendanceDoc, LateRequestDoc, DealerProfile, DealerSubmissionDoc, DealerTransactionDoc, DeliveryChannelStatus, LeaveRequestDoc, StaffProfile, UserDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import { CalendarIcon, CopyIcon, KeyRoundIcon, Loader2Icon, MailIcon, PencilIcon, StoreIcon, UserCheckIcon, UserCogIcon, UsersIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { DetailDrawer, DetailList, DetailSection } from "@/components/dialogs/detail-drawer";
import { EmptyState } from "@/components/feedback/empty-state";
import { AccountStatusBadge, SubmissionStatusBadge } from "@/components/feedback/status-badge";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection, useStaffProfiles } from "@/lib/data/firestore-hooks";
import { WhatsAppGlyph } from "@/features/repairs/whatsapp";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { formatDate, formatDateRange, formatDateTime, formatDurationMinutes, formatIstTime, formatPhone, istMinuteOfDay, toBusinessDateKey } from "@/lib/utils/format";
import { useOptions, useReady } from "./operations";
import { AttendancePolicyEditor, AttendanceReports, useAttendancePolicy } from "@/features/attendance/attendance-reports";
import { CorrectAttendanceDialog, MarkAbsentDialog } from "@/features/attendance/correct-attendance-dialog";

interface InviteModalState {
  url: string;
  title?: string;
  description?: string;
  expiresAt?: string;
  whatsappStatus?: DeliveryChannelStatus;
  emailStatus?: DeliveryChannelStatus;
  deliveryNote?: string | null;
}

function deliveryTone(status?: DeliveryChannelStatus): "success" | "warning" | "danger" | "outline" {
  if (status === "sent" || status === "delivered") return "success";
  if (status === "queued" || status === "pending") return "warning";
  if (status === "failed") return "danger";
  return "outline";
}

function inviteStatusOf(s: StaffProfile): "pending" | "accepted" | "revoked" | "expired" | "direct" {
  const sum = s.invitationSummary;
  if (!sum) return s.status === "invited" ? "pending" : "direct";
  if (sum.status === "revoked") return "revoked";
  if (sum.status === "accepted" || s.status === "active") return "accepted";
  const expMs = sum.expiresAt?.toMillis?.() ?? 0;
  if (expMs > 0 && expMs < Date.now()) return "expired";
  return "pending";
}

function inviteStatusTone(st: ReturnType<typeof inviteStatusOf>): "success" | "warning" | "danger" | "outline" {
  if (st === "accepted") return "success";
  if (st === "pending") return "warning";
  if (st === "revoked" || st === "expired") return "danger";
  return "outline";
}

/** One-time display of an invitation or password reset link with honest channel delivery status. */
function InviteLinkDialog({
  path,
  title,
  description,
  expiresAt,
  emailStatus,
  deliveryNote,
  onClose,
}: {
  path: string | null;
  title?: string;
  description?: string;
  expiresAt?: string;
  emailStatus?: DeliveryChannelStatus;
  deliveryNote?: string | null;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const url = path ? (path.startsWith("http") ? path : `${typeof window !== "undefined" ? window.location.origin : ""}${path}`) : "";
  const hasChannelStatus = Boolean(emailStatus);
  const inviteText = () => {
    const expiryLine = expiresAt ? `\n${t("auth.inviteExpiresOn", { date: formatDateTime(new Date(expiresAt), locale) })}` : "";
    return `${t("app.name")} — ${t("auth.inviteTitle")}\n${url}${expiryLine}`;
  };
  const copyMessage = () => {
    navigator.clipboard.writeText(inviteText()).then(() => toast.success(t("common.copied")), () => toast.error(t("common.copyFailed")));
  };
  return (
    <Dialog open={!!path} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{title ?? t("users.inviteTitle")}</DialogTitle>
          <DialogDescription>{description ?? t("users.inviteHint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input readOnly value={url} data-testid="invite-link" aria-label={title ?? t("users.inviteTitle")} />
            <Button variant="outline" size="icon" aria-label={t("common.copy")} onClick={() => navigator.clipboard.writeText(url).then(() => toast.success(t("common.copied")), () => toast.error(t("common.copyFailed")))}>
              <CopyIcon />
            </Button>
          </div>
          {expiresAt ? (
            <p className="text-xs text-muted-foreground">{t("auth.inviteExpiresOn", { date: formatDateTime(new Date(expiresAt), locale) })}</p>
          ) : null}
          {hasChannelStatus ? (
            <div className="space-y-2 rounded-lg border border-border bg-muted/35 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {emailStatus ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-muted-foreground">{t("staff.emailDelivery")}:</span>
                    <Badge tone={deliveryTone(emailStatus)}>{t(`staff.delivery.${emailStatus}` as TranslationKey)}</Badge>
                  </span>
                ) : null}
              </div>
              {deliveryNote ? <p className="text-muted-foreground">{deliveryNote}</p> : null}
            </div>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            {/* Click-to-Chat: WhatsApp opens with the invitation; the admin picks the contact and presses Send. */}
            <Button asChild size="sm" className="bg-[#25D366] text-white hover:bg-[#1ebe5b]">
              <a href={`https://wa.me/?text=${encodeURIComponent(inviteText())}`} target="_blank" rel="noopener noreferrer">
                <WhatsAppGlyph className="size-3.5" /> {t("staff.shareWhatsApp")}
              </a>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={copyMessage}>
              <CopyIcon className="size-3.5" /> {t("staff.copyMessage")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function UserStatusActions({ uid, status, role, hasDealerProfile, isSelf, deleted, onDeleted }: { uid: string; status: string; role?: UserDoc["role"]; hasDealerProfile?: boolean; isSelf?: boolean; deleted?: boolean; onDeleted?: () => void }) {
  const { t } = useI18n();
  const [linkModal, setLinkModal] = useState<InviteModalState | null>(null);
  const availableRoles: ("admin" | "staff" | "dealer")[] = hasDealerProfile ? ["admin", "staff", "dealer"] : ["admin", "staff"];
  if (deleted) {
    return <p className="text-xs text-muted-foreground">Login access has been permanently removed; business history is preserved.</p>;
  }
  return (
    <div className="flex flex-wrap gap-2">
      {!isSelf ? (
        <ActionDialog command="setUserStatus" title={t("users.changeStatus")} triggerLabel={t("users.changeStatus")} triggerVariant="outline" schema={S.userStatusSchema} extra={{ uid }} success={t("users.toasts.status")} fields={[
          { name: "status", label: t("common.status"), type: "select", required: true, options: (["active", "suspended", "deactivated"] as const).filter((s) => s !== status).map((s) => ({ value: s, label: t(`status.account.${s}`) })) },
          { name: "reason", label: t("common.reason"), type: "text", required: true },
        ]} />
      ) : null}
      {role && role !== "customer" && !isSelf ? (
        <ActionDialog command="changeUserRole" title="Change Role" description="Update this user's portal role and immediately refresh their access claims." triggerLabel="Change Role" triggerVariant="outline" schema={S.changeUserRoleSchema} extra={{ uid }} success="Role updated." initial={{ role }} fields={[
          { name: "role", label: t("users.role"), type: "select", required: true, options: availableRoles.map((r) => ({ value: r, label: t(`roles.${r}`) })) },
          { name: "designation", label: t("staff.designation"), type: "select", options: STAFF_DESIGNATIONS.map((d) => ({ value: d, label: t(`designations.${d}`) })) },
          { name: "reason", label: t("common.reason"), type: "text", required: true },
        ]} />
      ) : null}
      {status === "invited" ? (
        <>
          <CommandButton
            command="resendInvitation"
            input={{ uid, sendEmail: true }}
            label={t("users.resendInvite")}
            success={t("users.toasts.invite")}
            onDone={(d: { invitePath: string; expiresAt?: string; emailStatus?: DeliveryChannelStatus; deliveryNote?: string | null }) =>
              setLinkModal({ url: d.invitePath, expiresAt: d.expiresAt, emailStatus: d.emailStatus, deliveryNote: d.deliveryNote })
            }
          />
          <CommandButton
            command="revokeInvitation"
            input={{ uid }}
            label={t("staff.revokeInvite")}
            variant="outline"
            confirm={t("staff.revokeInviteConfirm")}
            success={t("staff.toasts.inviteRevoked")}
          />
        </>
      ) : status !== "deactivated" ? (
        <CommandButton
          command="resetUserAccess"
          input={{ uid }}
          label="Reset Password Link"
          variant="outline"
          success="Sessions revoked and reset link generated."
          onDone={(d: { kind: "invite" | "password_reset"; link: string }) =>
            setLinkModal({
              url: d.link,
              title: d.kind === "invite" ? t("users.inviteTitle") : "Password Reset Link",
              description: d.kind === "invite" ? t("users.inviteHint") : "Active sessions were revoked. Share this one-time password reset link directly with the user.",
            })
          }
        />
      ) : null}
      <CommandButton command="revokeUserSessions" input={{ uid }} label={t("users.revokeSessions")} success={t("users.toasts.revoked")} variant="ghost" confirm={t("users.revokeConfirm")} />
      {!isSelf ? (
        <ActionDialog
          command="deleteManagedUser"
          title="Delete User Access"
          description="This person can no longer sign in, starting now. Their past repairs, invoices and records are kept."
          triggerLabel="Delete User"
          triggerVariant="destructive"
          schema={S.deleteManagedUserSchema}
          extra={{ uid }}
          success="User login removed and business history preserved."
          onDone={() => onDeleted?.()}
          fields={[{ name: "reason", label: t("common.reason"), type: "text", required: true }]}
        />
      ) : null}
      <InviteLinkDialog
        path={linkModal?.url ?? null}
        title={linkModal?.title}
        description={linkModal?.description}
        expiresAt={linkModal?.expiresAt}
        emailStatus={linkModal?.emailStatus}
        deliveryNote={linkModal?.deliveryNote}
        onClose={() => setLinkModal(null)}
      />
    </div>
  );
}

/* ================================== staff ================================== */

export function AdminStaff() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const state = useStaffProfiles<StaffProfile>(ready ? "staffProfiles" : null, [orderBy("createdAt", "desc")], [ready]);
  const [inviteModal, setInviteModal] = useState<InviteModalState | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const allStaff = state.data ?? [];
  const selected = allStaff.find((s) => s.id === selectedId) ?? null;
  const invitedRows = allStaff.filter((s) => s.status === "invited" || Boolean(s.invitationSummary));
  const pendingCount = invitedRows.filter((s) => inviteStatusOf(s) === "pending").length;
  const invitationsState = state.status === "success" ? { ...state, data: invitedRows } : state;

  return (
    <PortalPage title={t("nav.items.staff")} description={t("staff.description")} actions={has("users.manage") ? (
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
        {isAdmin ? (
          <Button asChild variant="default" className="w-full sm:w-auto" data-testid="register-staff-link">
            <Link href="/admin/staff/register">{t("staff.register")}</Link>
          </Button>
        ) : null}
        <ActionDialog
          triggerVariant="outline"
          command="createManagedUser"
          title={t("staff.add")}
          description={t("staff.addHint")}
          triggerLabel={t("staff.add")}
          triggerTestId="add-staff"
          triggerSize="default"
          triggerClassName="w-full sm:w-auto"
          wide
          schema={S.createManagedUserSchema}
          extra={{ role: "staff", permissions: [...DEFAULT_STAFF_PERMISSIONS] }}
          success={t("staff.toasts.created")}
          onDone={(d: { invitePath: string; expiresAt?: string; emailStatus?: DeliveryChannelStatus; deliveryNote?: string | null }) =>
            setInviteModal({ url: d.invitePath, expiresAt: d.expiresAt, emailStatus: d.emailStatus, deliveryNote: d.deliveryNote })
          }
          initial={{ designation: "technician", sendEmail: true }}
          fields={[
            { name: "displayName", label: t("common.name"), type: "text", required: true },
            { name: "email", label: t("common.email"), type: "email", required: true },
            { name: "phone", label: t("fields.mobile"), type: "phone", required: true },
            { name: "designation", label: t("staff.designation"), type: "select", required: true, options: STAFF_DESIGNATIONS.map((d) => ({ value: d, label: t(`designations.${d}`) })) },
            { name: "department", label: t("staff.department"), type: "text" },
            { name: "employeeId", label: t("staff.employeeId"), type: "text" },
            { name: "joiningDate", label: t("staff.joiningDate"), type: "date" },
            { name: "invitationMessage", label: t("staff.invitationMessage"), type: "textarea", wide: true },
            { name: "sendEmail", label: t("staff.sendEmail"), type: "switch" },
          ]}
        />
      </div>
    ) : null}>
      <Tabs defaultValue="directory">
        <TabsList>
          <TabsTrigger value="directory">{t("staff.directoryTab")}</TabsTrigger>
          <TabsTrigger value="invitations" data-testid="staff-invitations-tab">
            {t("staff.invitationsTab")} {pendingCount ? <Badge tone="warning" className="ml-1">{pendingCount}</Badge> : null}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="directory" className="mt-4">
          <LiveTable
            testId="staff-table"
            state={state}
            csvName="staff"
            searchText={(s) => `${s.name} ${s.email} ${s.phone ?? ""} ${s.employeeId ?? ""} ${s.department ?? ""}`}
            onRowClick={(s) => setSelectedId(s.id)}
            empty={{ icon: UserCogIcon, title: t("staff.empty") }}
            columns={[
              { id: "name", header: t("common.name"), cell: (s) => <div><span className="font-medium">{s.name}</span>{s.employeeId ? <span className="ml-2 font-mono text-xs text-muted-foreground">{s.employeeId}</span> : null}</div>, value: (s) => s.name, sortable: true },
              { id: "designation", header: t("staff.designation"), cell: (s) => t(`designations.${s.designation}`), value: (s) => s.designation },
              { id: "email", header: t("common.email"), cell: (s) => s.email, value: (s) => s.email },
              { id: "phone", header: t("common.phone"), cell: (s) => formatPhone(s.phone), value: (s) => s.phone ?? "" },
              { id: "jobs", header: t("staff.activeJobs"), cell: (s) => Math.max(0, s.activeJobs ?? 0), value: (s) => s.activeJobs ?? 0, sortable: true },
              { id: "status", header: t("common.status"), cell: (s) => <AccountStatusBadge status={s.status} />, value: (s) => s.status, sortable: true },
              { id: "created", header: t("fields.created"), cell: (s) => (s.createdAt ? formatDate(s.createdAt.toDate(), locale) : ""), value: (s) => s.createdAt?.toMillis?.() ?? 0 },
            ]}
          />
        </TabsContent>
        <TabsContent value="invitations" className="mt-4">
          <LiveTable
            testId="staff-invitations-table"
            state={invitationsState}
            csvName="staff-invitations"
            searchText={(s) => `${s.name} ${s.email} ${s.phone ?? ""} ${s.designation}`}
            onRowClick={(s) => setSelectedId(s.id)}
            empty={{ icon: MailIcon, title: t("staff.noInvitations") }}
            columns={[
              { id: "name", header: t("common.name"), cell: (s) => <div><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{s.email}</p></div>, value: (s) => s.name, sortable: true },
              { id: "phone", header: t("common.phone"), cell: (s) => formatPhone(s.phone), value: (s) => s.phone ?? "" },
              { id: "designation", header: t("staff.designation"), cell: (s) => t(`designations.${s.designation}`), value: (s) => s.designation },
              { id: "created", header: t("fields.created"), cell: (s) => (s.invitationSummary?.createdAt ? formatDate(s.invitationSummary.createdAt.toDate(), locale) : s.createdAt ? formatDate(s.createdAt.toDate(), locale) : "—"), value: (s) => s.invitationSummary?.createdAt?.toMillis?.() ?? s.createdAt?.toMillis?.() ?? 0, sortable: true },
              { id: "expires", header: t("staff.expiresAt"), cell: (s) => (s.invitationSummary?.expiresAt ? formatDateTime(s.invitationSummary.expiresAt.toDate(), locale) : "—"), value: (s) => s.invitationSummary?.expiresAt?.toMillis?.() ?? 0, sortable: true },
              { id: "inviteStatus", header: t("staff.invitationStatus"), cell: (s) => { const st = inviteStatusOf(s); return <Badge tone={inviteStatusTone(st)}>{t(`staff.inviteStatus.${st}` as TranslationKey)}</Badge>; }, value: (s) => inviteStatusOf(s), sortable: true },
              { id: "registration", header: t("staff.registrationStatus"), cell: (s) => <AccountStatusBadge status={s.status} />, value: (s) => s.status, sortable: true },
              { id: "email", header: t("staff.emailDelivery"), cell: (s) => { const es: DeliveryChannelStatus = s.invitationSummary?.emailStatus ?? "skipped"; return <Badge tone={deliveryTone(es)}>{t(`staff.delivery.${es}` as TranslationKey)}</Badge>; }, value: (s) => s.invitationSummary?.emailStatus ?? "skipped" },
            ]}
          />
        </TabsContent>
      </Tabs>
      {selected ? (
        <DetailDrawer open onOpenChange={(o) => !o && setSelectedId(null)} title={selected.name} description={t(`designations.${selected.designation}`)}>
          <AccountStatusBadge status={selected.status} />
          <DetailList items={[
            { label: t("common.email"), value: selected.email },
            { label: t("common.phone"), value: formatPhone(selected.phone) },
            ...(selected.employeeId ? [{ label: t("staff.employeeId"), value: selected.employeeId }] : []),
            ...(selected.department ? [{ label: t("staff.department"), value: selected.department }] : []),
            ...(selected.joiningDate ? [{ label: t("staff.joiningDate"), value: selected.joiningDate }] : []),
            { label: t("staff.activeJobs"), value: Math.max(0, selected.activeJobs ?? 0) },
          ]} />
          {selected.invitationSummary ? (
            <DetailSection title={t("staff.invitationsTab")}>
              <DetailList items={[
                { label: t("staff.invitationStatus"), value: <Badge tone={inviteStatusTone(inviteStatusOf(selected))}>{t(`staff.inviteStatus.${inviteStatusOf(selected)}` as TranslationKey)}</Badge> },
                { label: t("staff.expiresAt"), value: selected.invitationSummary.expiresAt ? formatDateTime(selected.invitationSummary.expiresAt.toDate(), locale) : "—" },
                { label: t("staff.emailDelivery"), value: <Badge tone={deliveryTone(selected.invitationSummary.emailStatus)}>{t(`staff.delivery.${selected.invitationSummary.emailStatus ?? "skipped"}` as TranslationKey)}</Badge> },
              ]} />
              {selected.invitationSummary.deliveryNote ? <p className="mt-2 text-xs text-muted-foreground">{selected.invitationSummary.deliveryNote}</p> : null}
            </DetailSection>
          ) : null}
          {has("users.manage") ? (
            <>
              <UserStatusActions uid={selected.id} status={selected.status} role="staff" isSelf={selected.id === profile?.uid} deleted={Boolean((selected as StaffProfile & { deletedAt?: unknown }).deletedAt)} onDeleted={() => setSelectedId(null)} />
              <ActionDialog
                command="updateManagedUser"
                title={t("common.edit")}
                triggerLabel={t("common.edit")}
                triggerVariant="ghost"
                schema={S.updateManagedUserSchema}
                extra={{ uid: selected.id }}
                success={t("common.saved")}
                initial={{
                  displayName: selected.name,
                  phone: (selected.phone ?? "").replace(/^\+91/, ""),
                  designation: selected.designation,
                  department: selected.department ?? "",
                  employeeId: selected.employeeId ?? "",
                  joiningDate: selected.joiningDate ?? "",
                }}
                fields={[
                  { name: "displayName", label: t("common.name"), type: "text" },
                  { name: "phone", label: t("fields.mobile"), type: "phone" },
                  { name: "designation", label: t("staff.designation"), type: "select", options: STAFF_DESIGNATIONS.map((d) => ({ value: d, label: t(`designations.${d}`) })) },
                  { name: "department", label: t("staff.department"), type: "text" },
                  { name: "employeeId", label: t("staff.employeeId"), type: "text" },
                  { name: "joiningDate", label: t("staff.joiningDate"), type: "date" },
                ]}
              />
            </>
          ) : null}
        </DetailDrawer>
      ) : null}
      <InviteLinkDialog
        path={inviteModal?.url ?? null}
        expiresAt={inviteModal?.expiresAt}
        emailStatus={inviteModal?.emailStatus}
        deliveryNote={inviteModal?.deliveryNote}
        onClose={() => setInviteModal(null)}
      />
    </PortalPage>
  );
}

/* ================================== users ================================== */

export function AdminUsers() {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const { profile } = useAuth();
  const state = useLiveCollection<UserDoc>(ready ? "users" : null, [orderBy("createdAt", "desc")], [ready]);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "invited" | "suspended" | "deactivated">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  const allRows = state.data ?? [];
  const filteredState =
    state.status === "success" && statusFilter !== "all"
      ? { ...state, data: state.data.filter((u) => u.status === statusFilter) }
      : state;
  const selected = allRows.find((u) => u.id === selectedId) ?? null;

  return (
    <PortalPage
      title={t("nav.items.users")}
      description="Admin-controlled accounts for Admin, Staff, and Dealer portals. Public self-registration is disabled."
      actions={
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <Button asChild size="default" className="w-full sm:w-auto" data-testid="users-register-staff-link">
            <Link href="/admin/staff/register">{t("staff.register")}</Link>
          </Button>
          <ActionDialog command="createManagedUser" title={t("staff.add")} description={t("staff.addHint")} triggerLabel="Invite Staff" triggerVariant="outline" triggerSize="default" triggerClassName="w-full sm:w-auto" schema={S.createManagedUserSchema} extra={{ role: "staff", permissions: [...DEFAULT_STAFF_PERMISSIONS] }} success={t("staff.toasts.created")} onDone={(d: { invitePath: string }) => setInvite(d.invitePath)} initial={{ designation: "technician" }} fields={[
            { name: "displayName", label: t("common.name"), type: "text", required: true },
            { name: "email", label: t("common.email"), type: "email", required: true },
            { name: "phone", label: t("fields.mobile"), type: "phone", required: true },
            { name: "designation", label: t("staff.designation"), type: "select", required: true, options: STAFF_DESIGNATIONS.map((d) => ({ value: d, label: t(`designations.${d}`) })) },
          ]} />
          <ActionDialog command="createDealer" title={t("dealers.add")} description={t("dealers.addHint")} triggerLabel="Create Dealer" triggerVariant="outline" triggerSize="default" triggerClassName="w-full sm:w-auto" wide schema={S.createDealerAccountSchema} success={(d: { code: string; invitePath: string | null }) => t("dealers.toasts.created", { code: d.code })} onDone={(d: { code: string; invitePath: string | null }) => d.invitePath && setInvite(d.invitePath)} initial={{ businessType: "retail_shop", createLogin: true }} fields={[
            { name: "businessName", label: t("dealers.business"), type: "text", required: true },
            { name: "ownerName", label: t("dealers.owner"), type: "text", required: true },
            { name: "phone", label: t("fields.mobile"), type: "phone", required: true },
            { name: "email", label: t("common.email"), type: "email", required: true },
            { name: "address", label: t("common.address"), type: "text", required: true, wide: true },
            { name: "city", label: t("common.city"), type: "text", required: true },
            { name: "businessType", label: t("dealers.type"), type: "select", required: true, options: ["retail_shop", "service_center", "corporate", "other"].map((x) => ({ value: x, label: t(`dealerTypes.${x}` as TranslationKey) })) },
            { name: "notes", label: t("common.notes"), type: "textarea", wide: true },
            { name: "createLogin", label: t("dealers.createLogin"), type: "switch", wide: true },
          ]} />
          <ActionDialog command="createManagedUser" title={t("users.addAdmin")} description={t("users.addAdminHint")} triggerLabel={t("users.addAdmin")} triggerVariant="outline" triggerSize="default" triggerClassName="w-full sm:w-auto" schema={S.createManagedUserSchema} extra={{ role: "admin" }} success={t("staff.toasts.created")} onDone={(d: { invitePath: string }) => setInvite(d.invitePath)} fields={[
            { name: "displayName", label: t("common.name"), type: "text", required: true },
            { name: "email", label: t("common.email"), type: "email", required: true },
            { name: "phone", label: t("fields.mobile"), type: "phone", required: true },
          ]} />
        </div>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter users by account status">
          {(["all", "active", "invited", "suspended", "deactivated"] as const).map((st) => (
            <Button key={st} type="button" size="sm" variant={statusFilter === st ? "default" : "outline"} onClick={() => setStatusFilter(st)}>
              {st === "all" ? "All Statuses" : t(`status.account.${st}`)}
            </Button>
          ))}
        </div>
        <Button asChild size="sm" variant="ghost">
          <Link href="/admin/roles-permissions"><KeyRoundIcon /> {t("nav.items.rolesPermissions")}</Link>
        </Button>
      </div>
      <LiveTable
        testId="users-table"
        state={filteredState}
        csvName="users"
        searchText={(u) => `${u.displayName} ${u.email ?? ""} ${u.phone ?? ""} ${u.role} ${u.status}`}
        statusFilter={{ label: t("users.role"), options: (["admin", "staff", "dealer"] as const).map((r) => ({ value: r, label: t(`roles.${r}`) })), get: (u) => u.role }}
        onRowClick={(u) => setSelectedId(u.id)}
        empty={{ icon: UsersIcon, title: t("users.empty") }}
        columns={[
          { id: "name", header: t("common.name"), cell: (u) => <span className="font-medium">{u.displayName}</span>, value: (u) => u.displayName, sortable: true },
          { id: "role", header: t("users.role"), cell: (u) => <Badge tone="outline">{t(`roles.${u.role}`)}</Badge>, value: (u) => u.role, sortable: true },
          { id: "contact", header: t("users.contact"), cell: (u) => u.email ?? (u.phone ? formatPhone(u.phone) : "—"), value: (u) => u.email ?? u.phone ?? "" },
          { id: "status", header: t("common.status"), cell: (u) => <AccountStatusBadge status={u.status} />, value: (u) => u.status, sortable: true },
          { id: "last", header: t("users.lastLogin"), cell: (u) => (u.lastLoginAt ? formatDateTime(u.lastLoginAt.toDate(), locale) : "—"), value: (u) => u.lastLoginAt?.toMillis?.() ?? 0, sortable: true },
        ]}
      />
      {selected ? (
        <DetailDrawer open onOpenChange={(o) => !o && setSelectedId(null)} title={selected.displayName} description={`${t(`roles.${selected.role}`)}${selected.email ? ` · ${selected.email}` : ""}`}>
          <AccountStatusBadge status={selected.status} />
          <DetailList items={[
            { label: t("common.email"), value: selected.email ?? "—" },
            { label: t("common.phone"), value: selected.phone ? formatPhone(selected.phone) : "—" },
            { label: t("users.role"), value: t(`roles.${selected.role}`) },
            { label: t("users.lastLogin"), value: selected.lastLoginAt ? formatDateTime(selected.lastLoginAt.toDate(), locale) : "—" },
          ]} />
          {selected.role !== "customer" ? (
            <div className="space-y-3">
              <UserStatusActions
                uid={selected.id}
                status={selected.status}
                role={selected.role}
                hasDealerProfile={!!selected.dealerId}
                isSelf={selected.id === profile?.uid}
                deleted={Boolean(selected.deletedAt)}
                onDeleted={() => setSelectedId(null)}
              />
              <div className="flex flex-wrap gap-2">
                <ActionDialog
                  command="updateManagedUser"
                  title={t("common.edit")}
                  triggerLabel={t("common.edit")}
                  triggerVariant="outline"
                  schema={S.updateManagedUserSchema}
                  extra={{ uid: selected.id }}
                  success={t("common.saved")}
                  initial={{ displayName: selected.displayName, phone: (selected.phone ?? "").replace(/^\+91/, ""), designation: selected.designation ?? "technician" }}
                  fields={[
                    { name: "displayName", label: t("common.name"), type: "text" },
                    { name: "phone", label: t("fields.mobile"), type: "phone" },
                    ...(selected.role === "staff" ? [{ name: "designation", label: t("staff.designation"), type: "select" as const, options: STAFF_DESIGNATIONS.map((d) => ({ value: d, label: t(`designations.${d}`) })) }] : []),
                  ]}
                />
                {selected.role === "staff" ? (
                  <Button asChild size="sm" variant="ghost">
                    <Link href="/admin/roles-permissions"><KeyRoundIcon /> {t("nav.items.rolesPermissions")}</Link>
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("users.customerNote")}</p>
          )}
        </DetailDrawer>
      ) : null}
      <InviteLinkDialog path={invite} onClose={() => setInvite(null)} />
    </PortalPage>
  );
}

export function AdminRolesPermissions() {
  const { t } = useI18n();
  const { ready } = useReady();
  const staff = useLiveCollection<UserDoc>(ready ? "users" : null, [where("role", "==", "staff")], [ready]);
  const [uid, setUid] = useState<string | null>(null);
  const user = (staff.data ?? []).find((u) => u.id === uid) ?? null;
  const [draft, setDraft] = useState<Permission[]>([]);
  const { run, pending } = useCommand("updateUserPermissions", { success: t("roles.toasts.saved") });
  const groups = Object.entries(PERMISSIONS.reduce<Record<string, Permission[]>>((acc, p) => ((acc[p.split(".")[0]!] ??= []).push(p), acc), {}));
  return (
    <PortalPage title={t("nav.items.rolesPermissions")} description={t("roles.description")}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
        <Card>
          <CardHeader><CardTitle>{t("nav.items.staff")}</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            {(staff.data ?? []).length === 0 ? <EmptyState size="compact" icon={UserCogIcon} title={t("staff.empty")} /> : null}
            {(staff.data ?? []).map((u) => (
              <button key={u.id} type="button" onClick={() => { setUid(u.id); setDraft([...(u.permissions ?? [])]); }} className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-accent ${uid === u.id ? "bg-accent font-medium" : ""}`}>
                {u.displayName} <AccountStatusBadge status={u.status} />
              </button>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div><CardTitle>{user ? user.displayName : t("roles.selectStaff")}</CardTitle><p className="mt-1 text-xs text-muted-foreground">{t("roles.adminNote")}</p></div>
            {user ? <Button size="sm" disabled={pending} onClick={() => run({ uid: user.id, permissions: draft })} data-testid="save-permissions">{t("common.saveChanges")}</Button> : null}
          </CardHeader>
          <CardContent>
            {user ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {groups.map(([group, perms]) => (
                  <fieldset key={group} className="rounded-lg border border-border p-3">
                    <legend className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t(`permissionGroups.${group}` as TranslationKey)}</legend>
                    {perms.map((p) => (
                      <label key={p} className="flex items-center gap-2 py-1 text-[13px]">
                        {(STAFF_ALWAYS_PERMISSIONS as readonly string[]).includes(p) ? (
                          <>
                            <Checkbox checked disabled aria-label="Always on for staff" />
                            {t(`permissions.${p.replace(".", "_")}` as TranslationKey)}
                            <span className="text-[11px] text-muted-foreground">· always on for staff</span>
                          </>
                        ) : (
                          <>
                            <Checkbox checked={draft.includes(p)} onCheckedChange={(v) => setDraft((d) => (v ? [...d, p] : d.filter((x) => x !== p)))} />
                            {t(`permissions.${p.replace(".", "_")}` as TranslationKey)}
                          </>
                        )}
                      </label>
                    ))}
                  </fieldset>
                ))}
              </div>
            ) : (
              <EmptyState size="compact" icon={KeyRoundIcon} title={t("roles.selectStaff")} />
            )}
          </CardContent>
        </Card>
      </div>
    </PortalPage>
  );
}

/* ================================= dealers ================================= */

function DealerDrawer({ dealer, onClose }: { dealer: DealerProfile & { id: string }; onClose: () => void }) {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const txns = useLiveCollection<DealerTransactionDoc>(ready ? "dealerTransactions" : null, [where("dealerId", "==", dealer.id), orderBy("createdAt", "desc")], [ready, dealer.id], 100);
  return (
    <DetailDrawer open onOpenChange={(o) => !o && onClose()} title={dealer.businessName} description={`${dealer.code} · ${dealer.ownerName}`} testId="dealer-drawer">
      <div className="flex items-center gap-3"><AccountStatusBadge status={dealer.status} /><span className="text-sm">{t("dealers.balance")}: <Money paise={dealer.balancePaise} className="font-semibold" /></span></div>
      {has("dealers.manage") ? (
        <div className="flex flex-wrap gap-2">
          <ActionDialog command="createDealerLedgerTransaction" title={t("dealers.ledgerEntry")} description={t("dealers.ledgerHint")} triggerLabel={t("dealers.ledgerEntry")} triggerVariant="outline" idempotent schema={S.dealerLedgerSchema} extra={{ dealerId: dealer.id }} success={t("dealers.toasts.ledger")} fields={[
            { name: "type", label: t("fields.type"), type: "select", required: true, options: DEALER_TXN_TYPES.map((x) => ({ value: x, label: t(`ledger.types.${x}`) })) },
            { name: "amountPaise", label: t("payments.amount"), type: "money", required: true, description: t("dealers.adjustmentHint") },
            { name: "reference", label: t("payments.reference"), type: "text" },
            { name: "notes", label: t("common.notes"), type: "text" },
          ]} />
          <ActionDialog command="recordDealerSettlement" title={t("dealers.settlement")} triggerLabel={t("dealers.settlement")} idempotent schema={S.dealerLedgerSchema.omit({ type: true })} extra={{ dealerId: dealer.id }} success={t("dealers.toasts.ledger")} fields={[
            { name: "amountPaise", label: t("payments.amount"), type: "money", required: true },
            { name: "reference", label: t("payments.reference"), type: "text" },
            { name: "notes", label: t("common.notes"), type: "text" },
          ]} />
          <ActionDialog command="updateDealer" title={t("common.edit")} triggerLabel={t("common.edit")} triggerVariant="ghost" schema={S.updateDealerSchema} extra={{ dealerId: dealer.id }} success={t("common.saved")} initial={{ businessName: dealer.businessName, ownerName: dealer.ownerName, address: dealer.address, city: dealer.city, discountBps: String(dealer.discountBps / 100), notes: dealer.notes ?? "" }} fields={[
            { name: "businessName", label: t("dealers.business"), type: "text" },
            { name: "ownerName", label: t("dealers.owner"), type: "text" },
            { name: "address", label: t("common.address"), type: "text" },
            { name: "city", label: t("common.city"), type: "text" },
            { name: "notes", label: t("common.notes"), type: "textarea" },
          ]} />
          {dealer.uid ? (
            <UserStatusActions
              uid={dealer.uid}
              status={dealer.status}
              role="dealer"
              hasDealerProfile
              deleted={Boolean((dealer as DealerProfile & { deletedAt?: unknown }).deletedAt)}
              onDeleted={onClose}
            />
          ) : null}
        </div>
      ) : null}
      <DetailSection title={t("dealers.profile")}>
        <DetailList items={[
          { label: t("common.phone"), value: formatPhone(dealer.phone) },
          { label: t("common.email"), value: dealer.email },
          { label: t("common.address"), value: `${dealer.address}, ${dealer.city}` },
          { label: t("dealers.type"), value: t(`dealerTypes.${dealer.businessType}`) },
          { label: t("dealers.discount"), value: `${dealer.discountBps / 100}%` },
          { label: t("dealers.submissions"), value: dealer.totalSubmissions },
        ]} />
      </DetailSection>
      <DetailSection title={t("dealers.ledger")}>
        {(txns.data ?? []).length === 0 ? <EmptyState size="compact" icon={StoreIcon} title={t("dealers.noLedger")} /> : (
          <ul className="divide-y divide-border rounded-lg border border-border" data-testid="dealer-ledger">
            {(txns.data ?? []).map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                <div><p className="font-medium">{t(`ledger.types.${x.type}`)} {x.reference ? `· ${x.reference}` : ""}</p><p className="text-xs text-muted-foreground">{x.createdAt ? formatDateTime(x.createdAt.toDate(), locale) : ""}</p></div>
                <div className="text-right"><Money paise={x.amountPaise} /><p className="text-xs text-muted-foreground">{t("dealers.balanceAfter")}: <Money paise={x.balanceAfterPaise} /></p></div>
              </li>
            ))}
          </ul>
        )}
      </DetailSection>
    </DetailDrawer>
  );
}

function SubmissionReview({ sub, onClose }: { sub: DealerSubmissionDoc & { id: string }; onClose: () => void }) {
  const { t } = useI18n();
  const { ready, has } = useReady();
  const manage = has("dealers.manage");
  const canReadStaff = manage && (has("services.assign") || has("staff.view") || has("services.create"));
  const staff = useStaffProfiles<StaffProfile>(ready && canReadStaff ? "staffProfiles" : null, [], [ready, canReadStaff]);
  const o = useOptions();
  void o;
  return (
    <DetailDrawer open onOpenChange={(v) => !v && onClose()} title={`${sub.code} · ${sub.dealerName}`} description={`${sub.laptop.brand} ${sub.laptop.model}`} testId="submission-drawer">
      <SubmissionStatusBadge status={sub.status} />
      {manage ? (
        <div className="flex flex-wrap gap-2">
          {sub.status === "SUBMITTED" ? <CommandButton command="reviewDealerSubmission" input={{ submissionId: sub.id, action: "under_review" }} label={t("submissions.startReview")} success={t("common.saved")} /> : null}
          {["SUBMITTED", "UNDER_REVIEW"].includes(sub.status) ? (
            <>
              <ActionDialog command="reviewDealerSubmission" title={t("submissions.accept")} triggerLabel={t("submissions.accept")} triggerTestId="submission-accept" schema={S.reviewSubmissionSchema} extra={{ submissionId: sub.id, action: "accept" }} success={t("submissions.toasts.accepted")} fields={[{ name: "dealerPricePaise", label: t("submissions.dealerPrice"), type: "money", description: t("submissions.dealerPriceHint") }, { name: "note", label: t("common.notes"), type: "text" }]} />
              <ActionDialog command="reviewDealerSubmission" title={t("submissions.requestInfo")} triggerLabel={t("submissions.requestInfo")} triggerVariant="outline" schema={S.reviewSubmissionSchema} extra={{ submissionId: sub.id, action: "request_info" }} success={t("common.saved")} fields={[{ name: "note", label: t("submissions.question"), type: "textarea", required: true }]} />
              <ActionDialog command="reviewDealerSubmission" title={t("submissions.reject")} triggerLabel={t("submissions.reject")} triggerVariant="ghost" schema={S.reviewSubmissionSchema} extra={{ submissionId: sub.id, action: "reject" }} success={t("common.saved")} fields={[{ name: "note", label: t("common.reason"), type: "textarea", required: true }]} />
            </>
          ) : null}
          {sub.status === "ACCEPTED" && has("services.create") ? (
            <ActionDialog command="convertDealerSubmissionToService" title={t("submissions.convert")} triggerLabel={t("submissions.convert")} triggerTestId="submission-convert" schema={S.convertSubmissionSchema} extra={{ submissionId: sub.id }} success={(d: { code: string }) => t("bookings.toasts.converted", { code: d.code })} fields={[{ name: "assignedTechnicianId", label: t("fields.technician"), type: "select", options: (staff.data ?? []).filter((s) => s.status === "active").map((s) => ({ value: s.id, label: s.name })) }]} />
          ) : null}
        </div>
      ) : null}
      <DetailList items={[
        { label: t("submissions.endCustomer"), value: `${sub.endCustomerName} · ${formatPhone(sub.endCustomerPhone)}` },
        { label: t("fields.laptop"), value: `${sub.laptop.brand} ${sub.laptop.model} ${sub.laptop.serialNumber ?? ""}` },
        { label: t("fields.category"), value: t(`categories.${sub.problemCategory}`) },
        { label: t("fields.description"), value: sub.description },
        { label: t("submissions.condition"), value: sub.physicalCondition },
        { label: t("submissions.accessories"), value: sub.accessories ?? "—" },
        { label: t("submissions.media"), value: `${sub.images?.length ?? 0} ${t("submissions.photos")}${sub.voiceNote ? ` · ${t("submissions.voice")}` : ""}` },
        { label: t("submissions.dealerPrice"), value: sub.dealerPricePaise !== null ? <Money paise={sub.dealerPricePaise} /> : "—" },
        { label: t("submissions.reviewNote"), value: sub.reviewNote ?? "—" },
        { label: t("fields.serviceId"), value: sub.serviceCode ?? "—" },
      ]} />
    </DetailDrawer>
  );
}

export function AdminDealers() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const dealers = useLiveCollection<DealerProfile>(ready ? "dealerProfiles" : null, [orderBy("createdAt", "desc")], [ready]);
  const subs = useLiveCollection<DealerSubmissionDoc>(ready ? "dealerSubmissions" : null, [orderBy("createdAt", "desc")], [ready]);
  const [dealer, setDealer] = useState<(DealerProfile & { id: string }) | null>(null);
  const [subId, setSubId] = useState<string | null>(null);
  const sub = (subs.data ?? []).find((s) => s.id === subId) ?? null;
  const live = (dealer && (dealers.data ?? []).find((d) => d.id === dealer.id)) || dealer;
  const [invite, setInvite] = useState<string | null>(null);
  const pending = (subs.data ?? []).filter((s) => ["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFORMATION", "ACCEPTED"].includes(s.status)).length;
  return (
    <PortalPage title={t("nav.items.dealers")} description={t("dealers.description")} actions={has("dealers.manage") ? (
      <ActionDialog command="createDealer" title={t("dealers.add")} description={t("dealers.addHint")} triggerLabel={t("dealers.add")} triggerTestId="add-dealer" triggerSize="default" triggerClassName="w-full sm:w-auto" wide schema={S.createDealerAccountSchema} success={(d: { code: string; invitePath: string | null }) => t("dealers.toasts.created", { code: d.code })} onDone={(d: { code: string; invitePath: string | null }) => d.invitePath && setInvite(d.invitePath)} initial={{ businessType: "retail_shop", createLogin: true }} fields={[
        { name: "businessName", label: t("dealers.business"), type: "text", required: true },
        { name: "ownerName", label: t("dealers.owner"), type: "text", required: true },
        { name: "phone", label: t("fields.mobile"), type: "phone", required: true },
        { name: "email", label: t("common.email"), type: "email", required: true },
        { name: "address", label: t("common.address"), type: "text", required: true, wide: true },
        { name: "city", label: t("common.city"), type: "text", required: true },
        { name: "businessType", label: t("dealers.type"), type: "select", required: true, options: ["retail_shop", "service_center", "corporate", "other"].map((x) => ({ value: x, label: t(`dealerTypes.${x}` as TranslationKey) })) },
        { name: "notes", label: t("common.notes"), type: "textarea", wide: true },
        { name: "createLogin", label: t("dealers.createLogin"), type: "switch", wide: true },
      ]} />
    ) : null}>
      <Tabs defaultValue="submissions">
        <TabsList>
          <TabsTrigger value="submissions">{t("dealers.submissionsTab")} {pending ? <Badge tone="warning" className="ml-1">{pending}</Badge> : null}</TabsTrigger>
          <TabsTrigger value="dealers">{t("dealers.dealersTab")}</TabsTrigger>
        </TabsList>
        <TabsContent value="submissions" className="mt-4">
          <LiveTable
            testId="submissions-table"
            state={subs}
            csvName="dealer-submissions"
            searchText={(s) => `${s.code} ${s.dealerName} ${s.endCustomerName} ${s.laptop.brand} ${s.laptop.model}`}
            statusFilter={{ label: t("common.status"), options: SUBMISSION_STATUSES.map((s) => ({ value: s, label: t(`status.submission.${s}`) })), get: (s) => s.status }}
            onRowClick={(s) => setSubId(s.id)}
            empty={{ icon: StoreIcon, title: t("submissions.empty") }}
            columns={[
              { id: "code", header: t("fields.submissionId"), cell: (s) => <span className="font-mono text-xs">{s.code}</span>, value: (s) => s.code, sortable: true },
              { id: "dealer", header: t("dealers.business"), cell: (s) => s.dealerName, value: (s) => s.dealerName, sortable: true },
              { id: "laptop", header: t("fields.laptop"), cell: (s) => `${s.laptop.brand} ${s.laptop.model}`, value: (s) => s.laptop.model },
              { id: "status", header: t("common.status"), cell: (s) => <SubmissionStatusBadge status={s.status} />, value: (s) => s.status, sortable: true },
              { id: "created", header: t("fields.created"), cell: (s) => (s.createdAt ? formatDate(s.createdAt.toDate(), locale) : ""), value: (s) => s.createdAt?.toMillis?.() ?? 0, sortable: true },
            ]}
          />
        </TabsContent>
        <TabsContent value="dealers" className="mt-4">
          <LiveTable
            testId="dealers-table"
            state={dealers}
            csvName="dealers"
            searchText={(d) => `${d.code} ${d.businessName} ${d.ownerName} ${d.phone} ${d.city}`}
            onRowClick={setDealer}
            empty={{ icon: StoreIcon, title: t("dealers.empty") }}
            columns={[
              { id: "code", header: t("fields.dealerId"), cell: (d) => <span className="font-mono text-xs">{d.code}</span>, value: (d) => d.code, sortable: true },
              { id: "business", header: t("dealers.business"), cell: (d) => <span className="font-medium">{d.businessName}</span>, value: (d) => d.businessName, sortable: true },
              { id: "owner", header: t("dealers.owner"), cell: (d) => d.ownerName, value: (d) => d.ownerName },
              { id: "city", header: t("common.city"), cell: (d) => d.city, value: (d) => d.city, sortable: true },
              { id: "subs", header: t("dealers.submissions"), cell: (d) => d.totalSubmissions, value: (d) => d.totalSubmissions, sortable: true },
              { id: "balance", header: t("dealers.balance"), cell: (d) => <Money paise={d.balancePaise} />, value: (d) => d.balancePaise / 100, sortable: true },
              { id: "status", header: t("common.status"), cell: (d) => <AccountStatusBadge status={d.status} />, value: (d) => d.status },
            ]}
          />
        </TabsContent>
      </Tabs>
      {live ? <DealerDrawer dealer={live} onClose={() => setDealer(null)} /> : null}
      {sub ? <SubmissionReview sub={sub} onClose={() => setSubId(null)} /> : null}
      <InviteLinkDialog path={invite} onClose={() => setInvite(null)} />
    </PortalPage>
  );
}

/* =============================== attendance ================================ */

const DAILY_STATUS_STYLE: Record<string, string> = {
  present: "text-success font-semibold",
  half_day: "text-warning font-semibold",
  absent: "text-destructive font-semibold",
  in_progress: "text-info font-semibold",
  leave: "text-info font-semibold",
  upcoming: "text-muted-foreground font-medium",
  holiday: "text-primary font-semibold",
  weekly_off: "text-muted-foreground font-medium",
  needs_review: "text-warning font-semibold",
};


const fmtHm = (hm: string | null | undefined) => (hm && /^\d{2}:\d{2}$/.test(hm) ? formatClock12(Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))) : "—");

/** Late arrival requests: approve (adds today's attendance from the arrival time) or reject. */
function LateRequestsCard({ state, isAdmin }: { state: { status: string; data?: LateRequestDoc[] | null }; isAdmin: boolean }) {
  const rows = state.data ?? [];
  const pending = rows.filter((r) => r.status === "pending");
  return (
    <Card data-testid="late-requests">
      <CardHeader>
        <CardTitle>
          Late arrival requests
          {pending.length ? <span className="ml-2 text-xs font-medium text-warning">({pending.length} pending)</span> : null}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {state.status === "error" ? (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">Couldn&apos;t load late requests. Please refresh.</p>
        ) : rows.length === 0 ? (
          <EmptyState size="compact" icon={UserCheckIcon} title="No late requests" description="Staff who miss the 11:00 AM check-in can send one from their Attendance page." />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between" data-testid="late-request-row">
                <div className="min-w-0 flex-1">
                  <p className="text-foreground">
                    <span className="font-medium">{r.staffName}</span> · <span className="tabular-nums">{formatDate(r.date)}</span> · arriving <span className="tabular-nums">{fmtHm(r.expectedTime)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{r.reason}</p>
                  {r.decisionNote ? <p className="text-xs text-muted-foreground">Note: {r.decisionNote}</p> : null}
                </div>
                {r.status === "pending" && isAdmin ? (
                  <div className="flex gap-2">
                    <ActionDialog
                      command="decideLateArrival"
                      title="Approve late arrival"
                      description={`${r.staffName} · ${formatDate(r.date)}. Today's attendance is added from this check-in time (the absent mark is replaced and kept in the history).`}
                      triggerLabel="Approve"
                      triggerSize="sm"
                      triggerTestId={`late-approve-${r.id}`}
                      schema={S.lateArrivalDecisionSchema}
                      extra={{ requestId: r.id, decision: "approved" }}
                      initial={{ checkIn: r.expectedTime }}
                      success="Approved — attendance added"
                      fields={[
                        { name: "checkIn", label: "Check-in time", type: "time", required: true },
                        { name: "note", label: "Note (optional)", type: "text" },
                      ]}
                    />
                    <ActionDialog
                      command="decideLateArrival"
                      title="Reject late request"
                      description={`${r.staffName} · ${formatDate(r.date)} stays marked absent.`}
                      triggerLabel="Reject"
                      triggerVariant="ghost"
                      triggerSize="sm"
                      schema={S.lateArrivalDecisionSchema}
                      extra={{ requestId: r.id, decision: "rejected" }}
                      success="Request rejected"
                      fields={[{ name: "note", label: "Reason", type: "text", required: true }]}
                    />
                  </div>
                ) : (
                  <Badge tone={r.status === "approved" ? "success" : r.status === "rejected" ? "danger" : "neutral"}>
                    {r.status === "approved" ? `Approved · from ${fmtHm(r.approvedCheckIn)}` : r.status === "rejected" ? "Rejected" : "Waiting for admin"}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
export function AdminAttendance() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const canManage = isAdmin || has("attendance.manage");
  const canReadStaff = canManage || has("staff.view");

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const todayKey = toBusinessDateKey(new Date(nowMs));
  const currentMinute = istMinuteOfDay(new Date(nowMs)) ?? 0;
  const [date, setDate] = useState(() => toBusinessDateKey(new Date()));

  const day = useLiveCollection<AttendanceDoc>(ready ? "attendance" : null, [where("date", "==", date)], [ready, date]);
  const leaves = useLiveCollection<LeaveRequestDoc>(ready ? "leaveRequests" : null, [orderBy("createdAt", "desc")], [ready], 100);
  const lateReqs = useLiveCollection<LateRequestDoc>(ready && canManage ? "lateRequests" : null, [orderBy("createdAt", "desc")], [ready, canManage], 60);
  const staff = useStaffProfiles<StaffProfile>(ready && canReadStaff ? "staffProfiles" : null, [], [ready, canReadStaff]);
  const sharedPolicy = useAttendancePolicy(ready);
  const policy = sharedPolicy.policy;

  const sortedStaff = useMemo(
    () =>
      [...(staff.data ?? [])].sort((a, b) => {
        const aActive = a.status === "active" ? 0 : 1;
        const bActive = b.status === "active" ? 0 : 1;
        return aActive !== bActive ? aActive - bActive : (a.name ?? "").localeCompare(b.name ?? "");
      }),
    [staff.data],
  );

  const dayHoliday = useMemo(() => holidayOn(date, policy), [date, policy]);
  const isWeeklyOff = useMemo(() => policy.weeklyOffDays.includes(weekdayOf(date)), [date, policy]);

  const dailyRows = useMemo(() => {
    const records = day.data ?? [];
    const byStaff = new Map(records.map((r) => [r.staffId, r]));
    const allLeaves = leaves.data ?? [];
    const seen = new Set<string>();
    const people: { id: string; name: string }[] = [];

    for (const s of sortedStaff) {
      if (s.status === "active" || byStaff.has(s.id)) {
        seen.add(s.id);
        people.push({ id: s.id, name: s.name || "Staff member" });
      }
    }
    for (const r of records) {
      if (!seen.has(r.staffId)) {
        seen.add(r.staffId);
        people.push({ id: r.staffId, name: r.staffName || "Staff member" });
      }
    }

    return people
      .map((p) => {
        const record = byStaff.get(p.id) ?? null;
        const mine = allLeaves.filter((l) => l.staffId === p.id);
        const recLike = record
          ? {
              date,
              checkInMinute: (record.checkInAt ? istMinuteOfDay(record.checkInAt.toDate()) : null),
              checkOutMinute: (record.checkOutAt ? istMinuteOfDay(record.checkOutAt.toDate()) : null),
              workedMinutes: record.workedMinutes ?? 0,
              statusOverride: record.statusOverride ?? null,
              autoUnconfirmed: record.checkInMethod === "auto" && !record.corrected,
            }
          : null;
        const evaluation = evaluateDay(date, recLike, onApprovedLeave(date, mine), todayKey, policy, currentMinute);
        return { staffId: p.id, staffName: p.name, record, evaluation };
      })
      .sort((a, b) => {
        const order = (s: string) =>
          s === "in_progress" ? 0 : s === "present" ? 1 : s === "half_day" ? 2 : s === "upcoming" ? 3 : s === "leave" ? 4 : s === "absent" ? 5 : 6;
        const diff = order(a.evaluation.status) - order(b.evaluation.status);
        return diff !== 0 ? diff : (a.staffName ?? "").localeCompare(b.staffName ?? "");
      });
  }, [day.data, leaves.data, sortedStaff, date, todayKey, policy, currentMinute]);

  const summary = useMemo(() => {
    let present = 0;
    let late = 0;
    let halfDay = 0;
    let absent = 0;
    let notCheckedIn = 0;
    let onLeave = 0;
    for (const row of dailyRows) {
      const st = row.evaluation.status;
      if (st === "present" || st === "in_progress") present++;
      else if (st === "half_day") halfDay++;
      else if (st === "absent") absent++;
      else if (st === "upcoming") notCheckedIn++;
      else if (st === "leave") onLeave++;
      if (row.evaluation.late) late++;
    }
    return { present, late, halfDay, absent, notCheckedIn, onLeave };
  }, [dailyRows]);

  const dailyLoading = day.status === "loading" || (canReadStaff && staff.status === "loading") || sharedPolicy.loading;
  const pendingLeaves = useMemo(() => (leaves.data ?? []).filter((l) => l.status === "pending"), [leaves.data]);

  const statusText = (status: string) => {
    if (status === "upcoming") return "Not Checked In";
    if (status === "in_progress") return "Present (Working)";
    if (status === "present") return "Present";
    if (status === "half_day") return "Half Day";
    if (status === "absent") return "Absent";
    if (status === "leave") return "On Leave";
    if (status === "holiday") return dayHoliday ? `Holiday (${dayHoliday.name})` : "Holiday";
    if (status === "weekly_off") return "Weekly Off";
    if (status === "needs_review") return "Needs review (auto check-in)";
    return status;
  };

  const verificationText = (a: AttendanceDoc | null) => {
    if (!a || a.statusOverride === "absent") return "—";
    if (a.checkInMethod === "auto" && !a.corrected) return `Auto ${formatClock12(a.checkInAt ? istMinuteOfDay(a.checkInAt.toDate()) ?? 660 : 660)}`;
    if (a.verification === "photo_blink") return "Blink verified";
    if (a.verification === "photo") return "Photo only";
    if (a.checkInAt) return a.corrected ? "Admin entry" : "No photo";
    return "—";
  };

  return (
    <PortalPage
      title={t("nav.items.attendance")}
      description="Daily staff attendance, verified check-ins, admin corrections, reports, and policy."
      actions={
        isAdmin ? (
          <CorrectAttendanceDialog
            staffOptions={sortedStaff}
            defaultDate={date}
            triggerLabel={<><PencilIcon /> Correct Attendance</>}
            triggerVariant="default"
            triggerSize="default"
            triggerClassName="w-full sm:w-auto"
            triggerTestId="correct-attendance-trigger"
          />
        ) : undefined
      }
    >
      {/* Daily Attendance Card */}
      <Card data-testid="daily-attendance-card">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex flex-wrap items-center gap-2">
              <span>{t("attendance.day", { date: formatDate(`${date}T12:00:00+05:30`, locale) })}</span>
            </CardTitle>
            <CardDescription>
              {dayHoliday ? `Holiday: ${dayHoliday.name}` : isWeeklyOff ? "Weekly off" : `${formatClock12(policy.shiftStartMin)} – ${formatClock12(policy.shiftEndMin)}`}
            </CardDescription>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="h-10 flex-1 sm:w-44 sm:flex-none"
              aria-label={t("fields.date")}
              data-testid="daily-attendance-date"
            />
            {date !== todayKey ? (
              <Button variant="outline" size="default" onClick={() => setDate(todayKey)}>
                <CalendarIcon /> Today
              </Button>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Summary counts */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted/25 p-3.5 sm:grid-cols-5" data-testid="daily-attendance-summary">
            <div>
              <p className="text-xs text-muted-foreground">Present</p>
              <p className="mt-0.5 text-lg font-semibold text-success tabular-nums">{summary.present}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Late</p>
              <p className="mt-0.5 text-lg font-semibold text-warning tabular-nums">{summary.late}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Half Day</p>
              <p className="mt-0.5 text-lg font-semibold text-warning tabular-nums">{summary.halfDay}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Absent</p>
              <p className="mt-0.5 text-lg font-semibold text-destructive tabular-nums">{summary.absent}</p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="text-xs text-muted-foreground">Not Checked In</p>
              <p className="mt-0.5 text-lg font-semibold text-foreground tabular-nums" data-testid="attendance-missing">
                {summary.notCheckedIn}
              </p>
            </div>
          </div>

          {day.status === "error" ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
              {t("attendance.loadFailed")}
            </p>
          ) : dailyLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2Icon className="size-4 animate-spin" /> {t("common.loading")}
            </div>
          ) : dailyRows.length === 0 ? (
            <EmptyState size="compact" icon={UserCheckIcon} title={t("attendance.none")} />
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {dailyRows.map(({ staffId, staffName, record: a, evaluation: ev }) => {
                const isAbsent = ev.status === "absent";
                const canMarkAbsent = isAdmin && !isAbsent && ev.working;
                return (
                  <li
                    key={staffId}
                    data-testid="attendance-row"
                    className="flex flex-col gap-3 px-4 py-3.5 text-sm lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {a?.checkInPhotoUrl ? (
                        <SelfieThumb
                          key={a.checkInPhotoUrl}
                          url={a.checkInPhotoUrl}
                          label={t("attendance.viewPhoto", { name: staffName })}
                          expiredLabel={t("attendance.photoExpired")}
                        />
                      ) : (
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                          <UserCheckIcon className="size-4" aria-hidden="true" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-semibold text-foreground">{staffName}</span>
                          <span aria-hidden="true" className="text-muted-foreground">·</span>
                          <span className={cn("text-xs", DAILY_STATUS_STYLE[ev.status])}>{ev.status === "in_progress" && a?.checkInMethod === "auto" && !a.corrected ? "Auto check-in (not confirmed)" : statusText(ev.status)}</span>
                          {ev.late ? <span className="text-xs font-medium text-warning">· Late ({ev.lateMinutes}m)</span> : null}
                          {a?.autoAbsent && a.statusOverride === "absent" ? <span className="text-xs text-muted-foreground">· Not checked in by 11:00 AM</span> : null}
                          {a?.lateApproved ? <span className="text-xs font-medium text-success">· Late arrival approved</span> : null}
                          {ev.earlyDeparture ? <span className="text-xs font-medium text-warning">· Early out ({ev.earlyMinutes}m)</span> : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                          <span>
                            In: <strong className="font-medium text-foreground">{a?.statusOverride === "absent" ? "—" : formatIstTime(a?.checkInAt)}</strong>
                          </span>
                          <span>
                            Out:{" "}
                            <strong className="font-medium text-foreground">
                              {a?.statusOverride === "absent" ? "—" : formatIstTime(a?.checkOutAt)}
                            </strong>
                            {a?.checkOutMethod === "auto" ? " (Auto)" : ""}
                          </span>
                          <span>
                            Duration:{" "}
                            <strong className="font-medium text-foreground">
                              {ev.workedMinutes > 0 ? formatDurationMinutes(ev.workedMinutes) : "—"}
                            </strong>
                          </span>
                          <span>
                            Verification: <strong className="font-medium text-foreground">{verificationText(a)}</strong>
                          </span>
                        </div>

                        {a?.corrected ? (
                          <p className="text-xs text-muted-foreground">
                            Corrected{a.correctedBy?.name ? ` by ${a.correctedBy.name}` : ""}
                            {a.correctedAt ? ` on ${formatDateTime(a.correctedAt.toDate(), locale)}` : ""}
                            {a.correctionReason ? ` · Reason: ${a.correctionReason}` : ""}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    {isAdmin ? (
                      <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                        <CorrectAttendanceDialog
                          staffOptions={sortedStaff}
                          defaultStaffId={staffId}
                          defaultDate={date}
                          record={a}
                          triggerLabel={a ? "Edit" : "Record"}
                          triggerVariant="outline"
                          triggerSize="sm"
                          triggerClassName="flex-1 sm:flex-none"
                          triggerTestId={`attendance-edit-${staffId}`}
                        />
                        {canMarkAbsent ? (
                          <MarkAbsentDialog
                            staffId={staffId}
                            staffName={staffName}
                            date={date}
                            triggerVariant="ghost"
                            triggerSize="sm"
                            triggerClassName="flex-1 text-destructive hover:bg-destructive/10 hover:text-destructive sm:flex-none"
                            triggerTestId={`attendance-absent-${staffId}`}
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Day / Week / Month Reports */}
      <AttendanceReports
        scope="all"
        externalStaff={canReadStaff ? (staff.data ?? []) : undefined}
        externalStaffLoading={canReadStaff ? staff.status === "loading" : undefined}
        externalPolicy={sharedPolicy.policy}
        externalPolicyLoading={sharedPolicy.loading}
      />

      {/* Late arrival requests (after the 11:00 AM cutoff) — the admin approves and adds attendance */}
      {canManage ? <LateRequestsCard state={lateReqs} isAdmin={isAdmin} /> : null}

      {/* Leave Requests (kept concise) */}
      <Card>
        <CardHeader>
          <CardTitle>
            {t("attendance.leaves")}
            {pendingLeaves.length > 0 ? (
              <span className="ml-2 text-xs font-medium text-warning">({pendingLeaves.length} pending)</span>
            ) : null}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {leaves.status === "error" ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
              {t("attendance.loadFailed")}
            </p>
          ) : (leaves.data ?? []).length === 0 ? (
            <EmptyState size="compact" icon={UserCheckIcon} title={t("attendance.noLeaves")} />
          ) : (
            <ul className="divide-y divide-border">
              {(leaves.data ?? []).map((l) => (
                <li key={l.id} className="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="text-foreground">
                      <span className="font-medium">{l.staffName}</span> · <span className="tabular-nums">{formatDateRange(l.from, l.to)}</span> · {l.reason}
                    </p>
                    {l.decisionNote ? <p className="text-xs text-muted-foreground">{t("staffPortal.adminDecisionNote", { note: l.decisionNote })}</p> : null}
                  </div>
                  {l.status === "pending" && canManage && l.staffId !== profile?.uid ? (
                    <div className="flex gap-2">
                      <CommandButton command="decideLeave" input={{ leaveId: l.id, decision: "approved" }} label={t("common.approve")} success={t("common.saved")} />
                      <ActionDialog
                        command="decideLeave"
                        title={t("common.reject")}
                        description={`${l.staffName} · ${l.from} → ${l.to}`}
                        triggerLabel={t("common.reject")}
                        triggerVariant="ghost"
                        triggerSize="sm"
                        schema={S.leaveDecisionSchema}
                        extra={{ leaveId: l.id, decision: "rejected" }}
                        success={t("common.saved")}
                        fields={[{ name: "note", label: t("common.notes"), type: "text" }]}
                      />
                    </div>
                  ) : (
                    <span
                      className={cn(
                        "text-xs font-semibold",
                        l.status === "approved" ? "text-success" : l.status === "rejected" ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {t(`leave.${l.status}`)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Admin-only Attendance Policy Settings */}
      {isAdmin ? <AttendancePolicyEditor shared={sharedPolicy} /> : null}
    </PortalPage>
  );
}

/** Check-in selfie thumbnail. Selfies are auto-deleted after 30 days, so a missing file shows a placeholder. */
function SelfieThumb({ url, label, expiredLabel }: { url: string; label: string; expiredLabel: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span title={expiredLabel} aria-label={expiredLabel} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <UserCheckIcon className="size-4" aria-hidden="true" />
      </span>
    );
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className="shrink-0" aria-label={label}>
      {/* eslint-disable-next-line @next/next/no-img-element -- private check-in selfie served via /api/media */}
      <img src={url} alt="" className="size-10 rounded-full border border-border object-cover" loading="lazy" onError={() => setFailed(true)} />
    </a>
  );
}
