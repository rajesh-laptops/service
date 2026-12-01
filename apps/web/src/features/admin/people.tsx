"use client";

import { DEALER_TXN_TYPES, DEFAULT_STAFF_PERMISSIONS, PERMISSIONS, STAFF_DESIGNATIONS, SUBMISSION_STATUSES, type Permission } from "@lsc/constants";
import type { AttendanceDoc, DealerProfile, DealerSubmissionDoc, DealerTransactionDoc, LeaveRequestDoc, StaffProfile, UserDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import { CopyIcon, KeyRoundIcon, StoreIcon, UserCheckIcon, UserCogIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { AttachmentGallery } from "@/components/app/attachment-gallery";
import { LiveTable } from "@/components/app/live-table";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { DetailDrawer, DetailList, DetailSection } from "@/components/dialogs/detail-drawer";
import { EmptyState } from "@/components/feedback/empty-state";
import { AccountStatusBadge, SubmissionStatusBadge } from "@/components/feedback/status-badge";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate, formatDateTime, formatPhone, toBusinessDateKey } from "@/lib/utils/format";
import { useOptions, useReady } from "./operations";

/** One-time display of an invitation or password reset link. */
function InviteLinkDialog({ path, title, description, onClose }: { path: string | null; title?: string; description?: string; onClose: () => void }) {
  const { t } = useI18n();
  const url = path ? (path.startsWith("http") ? path : `${typeof window !== "undefined" ? window.location.origin : ""}${path}`) : "";
  return (
    <Dialog open={!!path} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{title ?? t("users.inviteTitle")}</DialogTitle>
          <DialogDescription>{description ?? t("users.inviteHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input readOnly value={url} data-testid="invite-link" aria-label={title ?? t("users.inviteTitle")} />
          <Button variant="outline" size="icon" aria-label={t("common.copy")} onClick={() => navigator.clipboard.writeText(url).then(() => toast.success(t("common.copied")), () => toast.error(t("common.copyFailed")))}>
            <CopyIcon />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function UserStatusActions({ uid, status, role, hasDealerProfile, isSelf, deleted, onDeleted }: { uid: string; status: string; role?: UserDoc["role"]; hasDealerProfile?: boolean; isSelf?: boolean; deleted?: boolean; onDeleted?: () => void }) {
  const { t } = useI18n();
  const [linkModal, setLinkModal] = useState<{ url: string; title?: string; description?: string } | null>(null);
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
        <CommandButton command="resendInvitation" input={{ uid }} label={t("users.resendInvite")} success={t("users.toasts.invite")} onDone={(d: { invitePath: string }) => setLinkModal({ url: d.invitePath })} />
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
          description="Removes Firebase Authentication login and deactivates this account immediately. Historical service jobs, invoices, dealer ledgers, and audit logs remain intact."
          triggerLabel="Delete User"
          triggerVariant="destructive"
          schema={S.deleteManagedUserSchema}
          extra={{ uid }}
          success="User login removed and business history preserved."
          onDone={() => onDeleted?.()}
          fields={[{ name: "reason", label: t("common.reason"), type: "text", required: true }]}
        />
      ) : null}
      <InviteLinkDialog path={linkModal?.url ?? null} title={linkModal?.title} description={linkModal?.description} onClose={() => setLinkModal(null)} />
    </div>
  );
}

/* ================================== staff ================================== */

export function AdminStaff() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const canView = has("staff.view");
  const state = useLiveCollection<StaffProfile>(ready && canView ? "staffProfiles" : null, [orderBy("createdAt", "desc")], [ready, canView]);
  const [invite, setInvite] = useState<string | null>(null);
  const [selected, setSelected] = useState<(StaffProfile & { id: string }) | null>(null);
  return (
    <PortalPage title={t("nav.items.staff")} description={t("staff.description")} actions={has("users.manage") ? (
      <div className="flex flex-wrap gap-2">
      {isAdmin ? <Button asChild variant="default" data-testid="register-staff-link"><Link href="/admin/staff/register">{t("staff.register")}</Link></Button> : null}
      <ActionDialog triggerVariant="outline" command="createManagedUser" title={t("staff.add")} description={t("staff.addHint")} triggerLabel={t("staff.add")} triggerTestId="add-staff" triggerSize="default" schema={S.createManagedUserSchema} extra={{ role: "staff", permissions: [...DEFAULT_STAFF_PERMISSIONS] }} success={t("staff.toasts.created")} onDone={(d: { invitePath: string }) => setInvite(d.invitePath)} initial={{ designation: "technician" }} fields={[
        { name: "displayName", label: t("common.name"), type: "text", required: true },
        { name: "email", label: t("common.email"), type: "email", required: true },
        { name: "phone", label: t("fields.mobile"), type: "phone", required: true },
        { name: "designation", label: t("staff.designation"), type: "select", required: true, options: STAFF_DESIGNATIONS.map((d) => ({ value: d, label: t(`designations.${d}`) })) },
      ]} />
      </div>
    ) : null}>
      <LiveTable
        testId="staff-table"
        state={state}
        csvName="staff"
        searchText={(s) => `${s.name} ${s.email} ${s.phone}`}
        onRowClick={setSelected}
        empty={{ icon: UserCogIcon, title: t("staff.empty") }}
        columns={[
          { id: "name", header: t("common.name"), cell: (s) => <span className="font-medium">{s.name}</span>, value: (s) => s.name, sortable: true },
          { id: "designation", header: t("staff.designation"), cell: (s) => t(`designations.${s.designation}`), value: (s) => s.designation },
          { id: "email", header: t("common.email"), cell: (s) => s.email, value: (s) => s.email },
          { id: "phone", header: t("common.phone"), cell: (s) => formatPhone(s.phone), value: (s) => s.phone },
          { id: "jobs", header: t("staff.activeJobs"), cell: (s) => Math.max(0, s.activeJobs ?? 0), value: (s) => s.activeJobs ?? 0, sortable: true },
          { id: "status", header: t("common.status"), cell: (s) => <AccountStatusBadge status={s.status} />, value: (s) => s.status, sortable: true },
          { id: "created", header: t("fields.created"), cell: (s) => (s.createdAt ? formatDate(s.createdAt.toDate(), locale) : ""), value: (s) => s.createdAt?.toMillis?.() ?? 0 },
        ]}
      />
      {selected ? (
        <DetailDrawer open onOpenChange={(o) => !o && setSelected(null)} title={selected.name} description={t(`designations.${selected.designation}`)}>
          <AccountStatusBadge status={selected.status} />
          <DetailList items={[{ label: t("common.email"), value: selected.email }, { label: t("common.phone"), value: formatPhone(selected.phone) }, { label: t("staff.activeJobs"), value: Math.max(0, selected.activeJobs ?? 0) }]} />
          {has("users.manage") ? (
            <>
              <UserStatusActions uid={selected.id} status={selected.status} role="staff" isSelf={selected.id === profile?.uid} deleted={Boolean((selected as StaffProfile & { deletedAt?: unknown }).deletedAt)} onDeleted={() => setSelected(null)} />
              <ActionDialog command="updateManagedUser" title={t("common.edit")} triggerLabel={t("common.edit")} triggerVariant="ghost" schema={S.updateManagedUserSchema} extra={{ uid: selected.id }} success={t("common.saved")} initial={{ displayName: selected.name, phone: selected.phone.replace(/^\+91/, ""), designation: selected.designation }} fields={[
                { name: "displayName", label: t("common.name"), type: "text" },
                { name: "phone", label: t("fields.mobile"), type: "phone" },
                { name: "designation", label: t("staff.designation"), type: "select", options: STAFF_DESIGNATIONS.map((d) => ({ value: d, label: t(`designations.${d}`) })) },
              ]} />
            </>
          ) : null}
        </DetailDrawer>
      ) : null}
      <InviteLinkDialog path={invite} onClose={() => setInvite(null)} />
    </PortalPage>
  );
}

/* ================================== users ================================== */

export function AdminUsers() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const { profile } = useAuth();
  const canManage = has("users.manage");
  const state = useLiveCollection<UserDoc>(ready && canManage ? "users" : null, [orderBy("createdAt", "desc")], [ready, canManage]);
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
        <div className="flex flex-wrap gap-2">
          <Button asChild size="default" data-testid="users-register-staff-link">
            <Link href="/admin/staff/register">{t("staff.register")}</Link>
          </Button>
          <ActionDialog command="createManagedUser" title={t("staff.add")} description={t("staff.addHint")} triggerLabel="Invite Staff" triggerVariant="outline" triggerSize="default" schema={S.createManagedUserSchema} extra={{ role: "staff", permissions: [...DEFAULT_STAFF_PERMISSIONS] }} success={t("staff.toasts.created")} onDone={(d: { invitePath: string }) => setInvite(d.invitePath)} initial={{ designation: "technician" }} fields={[
            { name: "displayName", label: t("common.name"), type: "text", required: true },
            { name: "email", label: t("common.email"), type: "email", required: true },
            { name: "phone", label: t("fields.mobile"), type: "phone", required: true },
            { name: "designation", label: t("staff.designation"), type: "select", required: true, options: STAFF_DESIGNATIONS.map((d) => ({ value: d, label: t(`designations.${d}`) })) },
          ]} />
          <ActionDialog command="createDealer" title={t("dealers.add")} description={t("dealers.addHint")} triggerLabel="Create Dealer" triggerVariant="outline" triggerSize="default" wide schema={S.createDealerAccountSchema} success={(d: { code: string; invitePath: string | null }) => t("dealers.toasts.created", { code: d.code })} onDone={(d: { code: string; invitePath: string | null }) => d.invitePath && setInvite(d.invitePath)} initial={{ businessType: "retail_shop", createLogin: true }} fields={[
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
          <ActionDialog command="createManagedUser" title={t("users.addAdmin")} description={t("users.addAdminHint")} triggerLabel={t("users.addAdmin")} triggerVariant="outline" triggerSize="default" schema={S.createManagedUserSchema} extra={{ role: "admin" }} success={t("staff.toasts.created")} onDone={(d: { invitePath: string }) => setInvite(d.invitePath)} fields={[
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
        <div className="flex flex-wrap items-center gap-1.5">
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/invitations">{t("nav.items.invitations")}</Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/admin/roles-permissions"><KeyRoundIcon /> {t("nav.items.rolesPermissions")}</Link>
          </Button>
        </div>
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
      <p className="text-xs text-muted-foreground">
        First-time deployment setup: run <code className="rounded bg-muted px-1.5 py-0.5 font-mono">npm run bootstrap:admin</code> once from a trusted server shell with Firebase Admin credentials to create the initial Admin account.
      </p>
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
  const { ready, has } = useReady();
  const canManage = has("users.manage");
  const staff = useLiveCollection<UserDoc>(ready && canManage ? "users" : null, [where("role", "==", "staff")], [ready, canManage]);
  const [uid, setUid] = useState<string | null>(null);
  const user = (staff.data ?? []).find((u) => u.id === uid) ?? null;
  const [draft, setDraft] = useState<Permission[]>([]);
  const { run, pending } = useCommand("updateUserPermissions", { success: t("roles.toasts.saved") });
  const groups = Object.entries(PERMISSIONS.reduce<Record<string, Permission[]>>((acc, p) => ((acc[p.split(".")[0]!] ??= []).push(p), acc), {}));
  return (
    <PortalPage title={t("nav.items.rolesPermissions")} description={t("roles.description")}>
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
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
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {groups.map(([group, perms]) => (
                  <fieldset key={group} className="rounded-lg border border-border p-3">
                    <legend className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t(`permissionGroups.${group}` as TranslationKey)}</legend>
                    {perms.map((p) => (
                      <label key={p} className="flex items-center gap-2 py-1 text-[13px]">
                        <Checkbox checked={draft.includes(p)} onCheckedChange={(v) => setDraft((d) => (v ? [...d, p] : d.filter((x) => x !== p)))} />
                        {t(`permissions.${p.replace(".", "_")}` as TranslationKey)}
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
  const canReadLedger = has("payments.view") || has("dealers.manage");
  const txns = useLiveCollection<DealerTransactionDoc>(ready && canReadLedger ? "dealerTransactions" : null, [where("dealerId", "==", dealer.id), orderBy("createdAt", "desc")], [ready, canReadLedger, dealer.id], 100);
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
          <ActionDialog
            command="updateDealer"
            title={t("common.edit")}
            triggerLabel={t("common.edit")}
            triggerVariant="ghost"
            schema={S.updateDealerSchema}
            extra={{ dealerId: dealer.id }}
            success={t("common.saved")}
            initial={{
              businessName: dealer.businessName,
              ownerName: dealer.ownerName,
              address: dealer.address,
              city: dealer.city,
              discountPercent: String(dealer.discountBps / 100),
              notes: dealer.notes ?? "",
            }}
            transform={(input) => {
              const { discountPercent, ...rest } = input;
              return {
                ...rest,
                ...(discountPercent !== undefined && discountPercent !== ""
                  ? { discountBps: Math.round(Number(discountPercent) * 100) }
                  : {}),
              };
            }}
            fields={[
              { name: "businessName", label: t("dealers.business"), type: "text" },
              { name: "ownerName", label: t("dealers.owner"), type: "text" },
              { name: "address", label: t("common.address"), type: "text" },
              { name: "city", label: t("common.city"), type: "text" },
              { name: "discountPercent", label: `${t("dealers.discount")} (%)`, type: "number", min: "0", max: "50", description: "0–50%" },
              { name: "notes", label: t("common.notes"), type: "textarea" },
            ]}
          />
          {dealer.uid ? <UserStatusActions uid={dealer.uid} status={dealer.status} /> : null}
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
  const staff = useLiveCollection<StaffProfile>(ready && canReadStaff ? "staffProfiles" : null, [], [ready, canReadStaff]);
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
      {sub.images?.length ? <AttachmentGallery items={sub.images} /> : null}
    </DetailDrawer>
  );
}

export function AdminDealers() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const params = useSearchParams();
  const canView = has("dealers.view");
  const dealers = useLiveCollection<DealerProfile>(ready && canView ? "dealerProfiles" : null, [orderBy("createdAt", "desc")], [ready, canView]);
  const subs = useLiveCollection<DealerSubmissionDoc>(ready && canView ? "dealerSubmissions" : null, [orderBy("createdAt", "desc")], [ready, canView]);
  const [dealer, setDealer] = useState<(DealerProfile & { id: string }) | null>(null);
  const submissionParam = params.get("submission");
  const [prevSubmissionParam, setPrevSubmissionParam] = useState<string | null>(submissionParam);
  const [subId, setSubId] = useState<string | null>(submissionParam);
  if (submissionParam !== prevSubmissionParam) {
    setPrevSubmissionParam(submissionParam);
    if (submissionParam) setSubId(submissionParam);
  }
  const sub = (subs.data ?? []).find((s) => s.id === subId) ?? null;
  const live = (dealer && (dealers.data ?? []).find((d) => d.id === dealer.id)) || dealer;
  const [invite, setInvite] = useState<string | null>(null);
  const pending = (subs.data ?? []).filter((s) => ["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFORMATION", "ACCEPTED"].includes(s.status)).length;
  return (
    <PortalPage title={t("nav.items.dealers")} description={t("dealers.description")} actions={has("dealers.manage") ? (
      <ActionDialog command="createDealer" title={t("dealers.add")} description={t("dealers.addHint")} triggerLabel={t("dealers.add")} triggerTestId="add-dealer" triggerSize="default" wide schema={S.createDealerAccountSchema} success={(d: { code: string; invitePath: string | null }) => t("dealers.toasts.created", { code: d.code })} onDone={(d: { code: string; invitePath: string | null }) => d.invitePath && setInvite(d.invitePath)} initial={{ businessType: "retail_shop", createLogin: true }} fields={[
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

export function AdminAttendance() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const canManage = has("attendance.manage");
  const [date, setDate] = useState(() => toBusinessDateKey(new Date()));
  const day = useLiveCollection<AttendanceDoc>(ready && canManage ? "attendance" : null, [where("date", "==", date)], [ready, canManage, date]);
  const month = date.slice(0, 7);
  const monthly = useLiveCollection<AttendanceDoc>(ready && canManage ? "attendance" : null, [where("date", ">=", `${month}-01`), where("date", "<=", `${month}-31`)], [ready, canManage, month], 2000);
  const leaves = useLiveCollection<LeaveRequestDoc>(ready && canManage ? "leaveRequests" : null, [orderBy("createdAt", "desc")], [ready, canManage], 100);
  const staff = useLiveCollection<StaffProfile>(ready && (canManage || has("staff.view")) ? "staffProfiles" : null, [], [ready, canManage]);
  const summary = Object.values(
    (monthly.data ?? []).reduce<Record<string, { name: string; days: number; late: number; minutes: number }>>((acc, a) => {
      const e = (acc[a.staffId] ??= { name: a.staffName, days: 0, late: 0, minutes: 0 });
      e.days += 1;
      e.late += a.late ? 1 : 0;
      e.minutes += a.workedMinutes;
      return acc;
    }, {}),
  );
  const time = (ts: { toDate(): Date } | null) => (ts ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(ts.toDate()) : "—");
  return (
    <PortalPage title={t("nav.items.attendance")} description={t("attendance.description")} actions={
      <ActionDialog command="correctAttendance" title={t("attendance.correct")} description={t("attendance.correctHint")} triggerLabel={t("attendance.correct")} triggerVariant="outline" schema={S.attendanceCorrectionSchema} success={t("common.saved")} initial={{ date }} fields={[
        { name: "staffId", label: t("nav.items.staff"), type: "select", required: true, options: (staff.data ?? []).map((s) => ({ value: s.id, label: s.name })) },
        { name: "date", label: t("fields.date"), type: "date", required: true },
        { name: "checkIn", label: t("attendance.checkIn"), type: "time", required: true },
        { name: "checkOut", label: t("attendance.checkOut"), type: "time" },
        { name: "reason", label: t("common.reason"), type: "text", required: true },
      ]} />
    }>
      <div className="flex items-center gap-2"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" aria-label={t("fields.date")} /></div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("attendance.day", { date: formatDate(`${date}T12:00:00+05:30`, locale) })}</CardTitle></CardHeader>
          <CardContent>
            {(day.data ?? []).length === 0 ? <EmptyState size="compact" icon={UserCheckIcon} title={t("attendance.none")} /> : (
              <ul className="divide-y divide-border">{(day.data ?? []).map((a) => (
                <li key={a.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="font-medium">{a.staffName}</span>
                  <span className="text-muted-foreground">{time(a.checkInAt)} – {time(a.checkOutAt)} · {Math.floor(a.workedMinutes / 60)}h {a.workedMinutes % 60}m</span>
                  <span className="flex gap-1">{a.late ? <Badge tone="warning">{t("attendance.late")}</Badge> : null}{a.corrected ? <Badge tone="outline">{t("attendance.corrected")}</Badge> : null}</span>
                </li>
              ))}</ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("attendance.monthly", { month })}</CardTitle></CardHeader>
          <CardContent>
            {summary.length === 0 ? <EmptyState size="compact" icon={UserCheckIcon} title={t("attendance.none")} /> : (
              <table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">{t("common.name")}</th><th>{t("attendance.days")}</th><th>{t("attendance.lateDays")}</th><th>{t("attendance.hours")}</th></tr></thead>
                <tbody>{summary.map((s) => <tr key={s.name} className="border-t border-border"><td className="py-1.5">{s.name}</td><td>{s.days}</td><td>{s.late}</td><td>{(s.minutes / 60).toFixed(1)}</td></tr>)}</tbody></table>
            )}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle>{t("attendance.leaves")}</CardTitle></CardHeader>
        <CardContent>
          {(leaves.data ?? []).length === 0 ? <EmptyState size="compact" icon={UserCheckIcon} title={t("attendance.noLeaves")} /> : (
            <ul className="divide-y divide-border">{(leaves.data ?? []).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span><span className="font-medium">{l.staffName}</span> · {l.from} → {l.to} · {l.reason}</span>
                {l.status === "pending" ? (
                  <span className="flex gap-2">
                    <CommandButton command="decideLeave" input={{ leaveId: l.id, decision: "approved" }} label={t("common.approve")} success={t("common.saved")} />
                    <CommandButton command="decideLeave" input={{ leaveId: l.id, decision: "rejected" }} label={t("common.reject")} success={t("common.saved")} variant="ghost" />
                  </span>
                ) : <Badge tone={l.status === "approved" ? "success" : "danger"}>{t(`leave.${l.status}`)}</Badge>}
              </li>
            ))}</ul>
          )}
        </CardContent>
      </Card>
    </PortalPage>
  );
}
