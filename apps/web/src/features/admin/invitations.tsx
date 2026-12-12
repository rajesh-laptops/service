"use client";

import {
  DEALER_PERMISSIONS,
  DEFAULT_DEALER_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  PERMISSIONS,
  STAFF_DESIGNATIONS,
  type DealerPermission,
  type InvitationRole,
  type InvitationStatus,
  type Permission,
  type StaffDesignation,
} from "@lsc/constants";
import type { AdminInvitationListItem } from "@lsc/shared-types";
import {
  BanIcon,
  CheckCircle2Icon,
  ClockIcon,
  CopyIcon,
  Loader2Icon,
  MailIcon,
  MailPlusIcon,
  MessageCircleIcon,
  RefreshCwIcon,
  SearchIcon,
  Share2Icon,
  ShieldCheckIcon,
  StoreIcon,
  UserPlusIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PortalPage } from "@/components/app/page";
import { EmptyState } from "@/components/feedback/empty-state";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/features/auth/auth-provider";
import { runCommand } from "@/lib/api/client";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDateTime } from "@/lib/utils/format";

interface CreatedInvitePayload {
  invitationId: string;
  role: InvitationRole;
  email: string;
  displayName: string;
  businessName?: string | null;
  invitePath: string;
  inviteUrl: string;
  expiresAt: string;
  expiresInHours: number;
}

const DEALER_PERM_LABELS: Record<DealerPermission, { label: string; description: string }> = {
  "dealer.submissions.create": {
    label: "Submit laptops for repair",
    description: "Create and edit repair submissions for end customers",
  },
  "dealer.orders.create": {
    label: "Place purchase orders",
    description: "Request bulk laptops/parts and respond to quotes",
  },
  "dealer.catalogue.view": {
    label: "View refurbished catalogue",
    description: "Browse available refurbished laptops and dealer pricing",
  },
  "dealer.inventory.view": {
    label: "View spare parts availability",
    description: "Browse active spare parts inventory",
  },
  "dealer.invoices.view": {
    label: "View invoices & statements",
    description: "Access dealer invoices, charges, and settlement history",
  },
};

const BUSINESS_TYPES = ["retail_shop", "service_center", "corporate", "other"] as const;

const STATUS_BADGE: Record<InvitationStatus, { tone: BadgeTone; label: string }> = {
  pending: { tone: "info", label: "Pending" },
  accepted: { tone: "success", label: "Accepted" },
  expired: { tone: "warning", label: "Expired" },
  revoked: { tone: "danger", label: "Revoked" },
};

function resolveShareUrl(invite: CreatedInvitePayload): string {
  if (invite.inviteUrl && /^https?:\/\//i.test(invite.inviteUrl)) return invite.inviteUrl;
  if (typeof window !== "undefined") return `${window.location.origin}${invite.invitePath}`;
  return invite.invitePath;
}

function ShareInviteDialog({
  invite,
  onClose,
}: {
  invite: CreatedInvitePayload | null;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const [copied, setCopied] = useState(false);

  if (!invite) return null;

  const url = resolveShareUrl(invite);
  const roleLabel = invite.role === "dealer" ? "Dealer" : "Staff";
  const shareText = `You have been invited as ${roleLabel} to Rajesh Laptop Repairs (${invite.email}). Open this single-use link to verify your email and activate your account: ${url}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const emailSubject = `Invitation to Rajesh Laptop Repairs (${roleLabel} Portal)`;
  const emailHref = `mailto:${encodeURIComponent(invite.email)}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(shareText)}`;
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success(t("common.copied"));
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error(t("common.copyFailed"));
    }
  };

  const nativeShare = async () => {
    try {
      await navigator.share({
        title: emailSubject,
        text: `Activate your Rajesh Laptop Repairs ${roleLabel} account (${invite.email})`,
        url,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t("common.close")} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheckIcon className="size-5 text-primary" />
            Secure Invitation Link Ready
          </DialogTitle>
          <DialogDescription>
            Bound to <span className="font-medium text-foreground">{invite.email}</span> ({roleLabel}
            {invite.businessName ? ` · ${invite.businessName}` : ""}). Copy or share it now — for security, the raw link
            is stored only as a cryptographic hash and will not be shown again.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex gap-2">
            <Input readOnly value={url} data-testid="generated-invite-link" aria-label="Invitation URL" className="font-mono text-xs" />
            <Button type="button" variant="default" onClick={copyLink} data-testid="copy-invite-link">
              {copied ? <CheckCircle2Icon /> : <CopyIcon />}
              {copied ? "Copied" : t("common.copy")}
            </Button>
          </div>

          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5">
              <ClockIcon className="size-3.5 shrink-0" />
              Expires on <strong className="text-foreground">{formatDateTime(new Date(invite.expiresAt), locale)}</strong> ({invite.expiresInHours}h · single-use · email verification required)
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button asChild type="button" variant="outline" size="sm">
              <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                <MessageCircleIcon /> Share on WhatsApp
              </a>
            </Button>
            <Button asChild type="button" variant="outline" size="sm">
              <a href={emailHref}>
                <MailIcon /> Share via Email
              </a>
            </Button>
            {canNativeShare ? (
              <Button type="button" variant="outline" size="sm" onClick={nativeShare}>
                <Share2Icon /> Share…
              </Button>
            ) : null}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function InviteStaffDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: (invite: CreatedInvitePayload) => void;
}) {
  const { t } = useI18n();
  const { getToken } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [designation, setDesignation] = useState<StaffDesignation>("technician");
  const [expiresInHours, setExpiresInHours] = useState("72");
  const [notes, setNotes] = useState("");
  const [permissions, setPermissions] = useState<Permission[]>([...DEFAULT_STAFF_PERMISSIONS]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const togglePerm = (perm: Permission) => {
    setPermissions((prev) => (prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]));
  };

  const reset = () => {
    setDisplayName("");
    setEmail("");
    setPhone("");
    setDesignation("technician");
    setExpiresInHours("72");
    setNotes("");
    setPermissions([...DEFAULT_STAFF_PERMISSIONS]);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!displayName.trim() || !email.trim()) {
      setError("Staff name and email are required.");
      return;
    }
    if (permissions.length === 0) {
      setError("Select at least one staff permission.");
      return;
    }
    const ttl = Math.max(1, Math.min(720, Number.parseInt(expiresInHours, 10) || 72));
    setBusy(true);
    try {
      const token = await getToken();
      const res = await runCommand<CreatedInvitePayload>(
        "createStaffInvitation",
        {
          displayName: displayName.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          designation,
          permissions,
          notes: notes.trim() || undefined,
          expiresInHours: ttl,
        },
        token,
      );
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      toast.success("Staff invitation generated.");
      reset();
      onOpenChange(false);
      onCreated(res.data);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent closeLabel={t("common.close")} className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlusIcon className="size-5 text-primary" />
            Invite Staff Member
          </DialogTitle>
          <DialogDescription>
            Generate a single-use, email-bound invitation link. The staff member will verify their email and receive only
            the permissions you approve below.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4" data-testid="invite-staff-form">
          {error ? (
            <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">
              {error}
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="staff-invite-name">Full name *</Label>
              <Input
                id="staff-invite-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Ravi Kumar"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="staff-invite-email">Work email *</Label>
              <Input
                id="staff-invite-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@example.com"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="staff-invite-phone">Mobile number (optional)</Label>
              <Input
                id="staff-invite-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
              />
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="staff-invite-designation">Designation *</Label>
              <Select value={designation} onValueChange={(v) => setDesignation(v as StaffDesignation)}>
                <SelectTrigger id="staff-invite-designation">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STAFF_DESIGNATIONS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {t(`designations.${d}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="staff-invite-ttl">Link validity (hours)</Label>
              <Select value={expiresInHours} onValueChange={setExpiresInHours}>
                <SelectTrigger id="staff-invite-ttl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="24">24 hours</SelectItem>
                  <SelectItem value="72">72 hours (Recommended)</SelectItem>
                  <SelectItem value="168">7 days</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="staff-invite-notes">Internal note (optional)</Label>
              <Input
                id="staff-invite-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Bench shift / joining notes"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-sm font-medium">
                Approved Staff Permissions ({permissions.length}/{PERMISSIONS.length})
              </Label>
              <div className="flex gap-1.5">
                <Button type="button" size="sm" variant="outline" onClick={() => setPermissions([...DEFAULT_STAFF_PERMISSIONS])}>
                  Defaults
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setPermissions([...PERMISSIONS])}>
                  Select all
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setPermissions([])}>
                  Clear
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-1 max-h-56 gap-2 overflow-y-auto pt-1 sm:grid-cols-2">
              {PERMISSIONS.map((perm) => (
                <label
                  key={perm}
                  className="flex cursor-pointer items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-xs hover:border-border hover:bg-muted/40"
                >
                  <Checkbox checked={permissions.includes(perm)} onCheckedChange={() => togglePerm(perm)} />
                  <span>{t(`permissions.${perm}` as TranslationKey)}</span>
                </label>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={busy} data-testid="submit-staff-invite">
              {busy ? <Loader2Icon className="animate-spin" /> : <MailPlusIcon />}
              Generate Staff Invite Link
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function InviteDealerDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: (invite: CreatedInvitePayload) => void;
}) {
  const { t } = useI18n();
  const { getToken } = useAuth();
  const [ownerName, setOwnerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [businessType, setBusinessType] = useState<(typeof BUSINESS_TYPES)[number]>("retail_shop");
  const [discountPercent, setDiscountPercent] = useState("0");
  const [expiresInHours, setExpiresInHours] = useState("72");
  const [notes, setNotes] = useState("");
  const [dealerPermissions, setDealerPermissions] = useState<DealerPermission[]>([...DEFAULT_DEALER_PERMISSIONS]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const togglePerm = (perm: DealerPermission) => {
    setDealerPermissions((prev) => (prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]));
  };

  const reset = () => {
    setOwnerName("");
    setBusinessName("");
    setEmail("");
    setPhone("");
    setAddress("");
    setCity("");
    setBusinessType("retail_shop");
    setDiscountPercent("0");
    setExpiresInHours("72");
    setNotes("");
    setDealerPermissions([...DEFAULT_DEALER_PERMISSIONS]);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!ownerName.trim() || !businessName.trim() || !email.trim()) {
      setError("Dealer name, business/shop name, and email are required.");
      return;
    }
    if (dealerPermissions.length === 0) {
      setError("Select at least one dealer permission.");
      return;
    }
    const pct = Number.parseFloat(discountPercent);
    const discountBps = Number.isFinite(pct) ? Math.max(0, Math.min(10000, Math.round(pct * 100))) : 0;
    const ttl = Math.max(1, Math.min(720, Number.parseInt(expiresInHours, 10) || 72));

    setBusy(true);
    try {
      const token = await getToken();
      const res = await runCommand<CreatedInvitePayload>(
        "createDealerInvitation",
        {
          ownerName: ownerName.trim(),
          businessName: businessName.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          address: address.trim() || undefined,
          city: city.trim() || undefined,
          businessType,
          discountBps,
          dealerPermissions,
          notes: notes.trim() || undefined,
          expiresInHours: ttl,
        },
        token,
      );
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      toast.success("Dealer invitation generated.");
      reset();
      onOpenChange(false);
      onCreated(res.data);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent closeLabel={t("common.close")} className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <StoreIcon className="size-5 text-primary" />
            Invite Dealer Partner
          </DialogTitle>
          <DialogDescription>
            Create a scoped, single-use dealer invitation. Once accepted after email verification, the dealer can access
            only their own records and the permissions you assign below.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4" data-testid="invite-dealer-form">
          {error ? (
            <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">
              {error}
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="dealer-invite-owner">Dealer / Owner name *</Label>
              <Input
                id="dealer-invite-owner"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="e.g. Suresh Reddy"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="dealer-invite-business">Business / Shop name *</Label>
              <Input
                id="dealer-invite-business"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Sri Sai Computers"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="dealer-invite-email">Email address *</Label>
              <Input
                id="dealer-invite-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="dealer@example.com"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="dealer-invite-phone">Contact number (optional)</Label>
              <Input
                id="dealer-invite-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
              />
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="dealer-invite-type">Business type</Label>
              <Select value={businessType} onValueChange={(v) => setBusinessType(v as (typeof BUSINESS_TYPES)[number])}>
                <SelectTrigger id="dealer-invite-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BUSINESS_TYPES.map((bt) => (
                    <SelectItem key={bt} value={bt}>
                      {t(`dealerTypes.${bt}` as TranslationKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="dealer-invite-discount">Dealer discount (%)</Label>
              <Input
                id="dealer-invite-discount"
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="dealer-invite-city">City (optional)</Label>
              <Input id="dealer-invite-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Karimnagar" />
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="dealer-invite-ttl">Link validity (hours)</Label>
              <Select value={expiresInHours} onValueChange={setExpiresInHours}>
                <SelectTrigger id="dealer-invite-ttl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="24">24 hours</SelectItem>
                  <SelectItem value="72">72 hours (Recommended)</SelectItem>
                  <SelectItem value="168">7 days</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-1.5">
            <Label htmlFor="dealer-invite-address">Shop address (optional)</Label>
            <Input
              id="dealer-invite-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, area, landmark"
            />
          </div>

          <div className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-sm font-medium">
                Dealer Permissions ({dealerPermissions.length}/{DEALER_PERMISSIONS.length})
              </Label>
              <Button type="button" size="sm" variant="outline" onClick={() => setDealerPermissions([...DEFAULT_DEALER_PERMISSIONS])}>
                Reset defaults
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-2 pt-1">
              {DEALER_PERMISSIONS.map((perm) => (
                <label
                  key={perm}
                  className="flex cursor-pointer items-start gap-2.5 rounded-md border border-transparent px-2 py-1.5 text-xs hover:border-border hover:bg-muted/40"
                >
                  <Checkbox
                    checked={dealerPermissions.includes(perm)}
                    onCheckedChange={() => togglePerm(perm)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block font-medium text-foreground">{DEALER_PERM_LABELS[perm].label}</span>
                    <span className="text-muted-foreground">{DEALER_PERM_LABELS[perm].description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-1.5">
            <Label htmlFor="dealer-invite-notes">Configuration notes (optional)</Label>
            <Textarea
              id="dealer-invite-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Billing terms, settlement cycle, or special handling instructions"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={busy} data-testid="submit-dealer-invite">
              {busy ? <Loader2Icon className="animate-spin" /> : <StoreIcon />}
              Generate Dealer Invite Link
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AdminInvitations() {
  const { t, locale } = useI18n();
  const { status: authStatus, profile, getToken } = useAuth();
  const isAdmin = authStatus === "signed_in" && profile?.role === "admin";

  const [items, setItems] = useState<AdminInvitationListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<"all" | InvitationStatus>("all");
  const [roleFilter, setRoleFilter] = useState<"all" | InvitationRole>("all");
  const [search, setSearch] = useState("");

  const [staffOpen, setStaffOpen] = useState(false);
  const [dealerOpen, setDealerOpen] = useState(false);
  const [shareInvite, setShareInvite] = useState<CreatedInvitePayload | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<AdminInvitationListItem | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const loadInvitations = useCallback(
    async (silent = false) => {
      if (!isAdmin) return;
      if (silent) setRefreshing(true);
      try {
        const token = await getToken();
        const res = await runCommand<{ items: AdminInvitationListItem[] }>("listInvitations", { limit: 200 }, token);
        if (!res.ok) {
          setLoadError(res.error.message);
        } else {
          setItems(res.data.items);
          setLoadError(null);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getToken, isAdmin],
  );

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    const sync = async () => {
      const token = await getToken();
      const res = await runCommand<{ items: AdminInvitationListItem[] }>("listInvitations", { limit: 200 }, token);
      if (!active) return;
      if (!res.ok) setLoadError(res.error.message);
      else {
        setItems(res.data.items);
        setLoadError(null);
      }
      setLoading(false);
    };
    void sync();

    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void sync();
    }, 30_000);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [getToken, isAdmin]);

  const counts = useMemo(() => {
    const out = { total: items.length, pending: 0, accepted: 0, expired: 0, revoked: 0 };
    for (const item of items) out[item.status] += 1;
    return out;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (roleFilter !== "all" && item.role !== roleFilter) return false;
      if (!q) return true;
      const hay = `${item.displayName} ${item.businessName ?? ""} ${item.email} ${item.phone ?? ""} ${item.acceptedByEmail ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, roleFilter, search, statusFilter]);

  const handleCreated = (invite: CreatedInvitePayload) => {
    setShareInvite(invite);
    void loadInvitations(true);
  };

  const confirmRevoke = async () => {
    if (!revokeTarget) return;
    setActionBusyId(revokeTarget.id);
    try {
      const token = await getToken();
      const res = await runCommand(
        "revokeInvitationRecord",
        { invitationId: revokeTarget.id, reason: revokeReason.trim() || undefined },
        token,
      );
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success("Invitation revoked.");
      setRevokeTarget(null);
      setRevokeReason("");
      await loadInvitations(true);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRegenerate = async (item: AdminInvitationListItem) => {
    setActionBusyId(item.id);
    try {
      const token = await getToken();
      const res = await runCommand<CreatedInvitePayload>(
        "regenerateInvitation",
        { invitationId: item.id, expiresInHours: 72 },
        token,
      );
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success("Fresh invitation link generated.");
      setShareInvite(res.data);
      await loadInvitations(true);
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <PortalPage
      title={t("nav.items.invitations")}
      description="Issue, track, revoke, and regenerate single-use invitation links for Staff and Dealer onboarding."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => setStaffOpen(true)} data-testid="open-invite-staff">
            <UserPlusIcon /> Invite Staff
          </Button>
          <Button type="button" variant="outline" onClick={() => setDealerOpen(true)} data-testid="open-invite-dealer">
            <StoreIcon /> Invite Dealer
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Refresh invitations"
            onClick={() => void loadInvitations(true)}
            disabled={refreshing}
          >
            <RefreshCwIcon className={refreshing ? "animate-spin" : undefined} />
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Total Invitations</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">{counts.total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Pending</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums text-primary">{counts.pending}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Accepted</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{counts.accepted}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Expired / Revoked</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums text-muted-foreground">{counts.expired + counts.revoked}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="space-y-4 pt-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter invitations by status">
              {(["all", "pending", "accepted", "expired", "revoked"] as const).map((st) => (
                <Button
                  key={st}
                  type="button"
                  size="sm"
                  variant={statusFilter === st ? "default" : "outline"}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === "all" ? "All" : STATUS_BADGE[st].label}
                </Button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1" role="group" aria-label="Filter invitations by role">
                {(["all", "staff", "dealer"] as const).map((r) => (
                  <Button
                    key={r}
                    type="button"
                    size="sm"
                    variant={roleFilter === r ? "secondary" : "ghost"}
                    onClick={() => setRoleFilter(r)}
                  >
                    {r === "all" ? "All roles" : r === "staff" ? "Staff" : "Dealers"}
                  </Button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <SearchIcon className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, shop, email..."
                  className="pl-8"
                  aria-label="Search invitations"
                />
              </div>
            </div>
          </div>

          {loadError ? (
            <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">
              {loadError}
            </p>
          ) : null}

          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
              <Loader2Icon className="mr-2 size-4 animate-spin" /> Loading invitations…
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={MailPlusIcon}
              title="No invitations found"
              description={
                items.length === 0
                  ? "Generate a Staff or Dealer invitation link to onboard team members and business partners securely."
                  : "No invitations match your current filter or search query."
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <Table data-testid="invitations-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>Invitee</TableHead>
                    <TableHead>Role & Permissions</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Issued / Expires</TableHead>
                    <TableHead>Acceptance / Audit</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((item) => {
                    const badge = STATUS_BADGE[item.status];
                    const busy = actionBusyId === item.id;
                    return (
                      <TableRow key={item.id}>
                        <TableCell>
                          <div className="font-medium text-foreground">{item.displayName}</div>
                          {item.businessName ? (
                            <div className="text-xs font-medium text-muted-foreground">{item.businessName}</div>
                          ) : null}
                          <div className="text-xs text-muted-foreground">{item.email}</div>
                          {item.phone ? <div className="text-xs text-muted-foreground">{item.phone}</div> : null}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={item.role === "dealer" ? "info" : "neutral"}>
                              {item.role === "dealer" ? "Dealer" : "Staff"}
                            </Badge>
                            {item.designation ? (
                              <span className="text-xs text-muted-foreground">
                                {t(`designations.${item.designation}`)}
                              </span>
                            ) : null}
                            {item.role === "dealer" && item.discountBps ? (
                              <span className="text-xs text-muted-foreground">
                                {(item.discountBps / 100).toFixed(1)}% disc.
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {item.role === "staff"
                              ? `${item.permissions.length} staff permission${item.permissions.length === 1 ? "" : "s"}`
                              : `${item.dealerPermissions.length || DEALER_PERMISSIONS.length} dealer permission${(item.dealerPermissions.length || DEALER_PERMISSIONS.length) === 1 ? "" : "s"}`}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge tone={badge.tone}>{badge.label}</Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          <div>Issued {formatDateTime(new Date(item.createdAt), locale)}</div>
                          <div>By {item.createdByName}</div>
                          <div className="mt-0.5 text-foreground/80">
                            Expires {formatDateTime(new Date(item.expiresAt), locale)}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {item.status === "accepted" ? (
                            <div>
                              <div className="font-medium text-foreground">
                                {item.acceptedByName || item.acceptedByEmail || item.email}
                              </div>
                              {item.acceptedByEmail ? <div>{item.acceptedByEmail}</div> : null}
                              {item.acceptedAt ? (
                                <div className="mt-0.5 text-emerald-600 dark:text-emerald-400">
                                  Accepted {formatDateTime(new Date(item.acceptedAt), locale)}
                                </div>
                              ) : null}
                            </div>
                          ) : item.status === "revoked" ? (
                            <div>
                              <div>Revoked by {item.revokedByName ?? "Admin"}</div>
                              {item.revokedAt ? <div>{formatDateTime(new Date(item.revokedAt), locale)}</div> : null}
                              {item.revokeReason ? <div className="italic">{item.revokeReason}</div> : null}
                            </div>
                          ) : item.status === "expired" ? (
                            <span>Link expired before acceptance</span>
                          ) : (
                            <span>Awaiting email-verified acceptance</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1.5">
                            {item.status === "pending" ? (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => void handleRegenerate(item)}
                                >
                                  {busy ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
                                  Regenerate
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  disabled={busy}
                                  onClick={() => {
                                    setRevokeTarget(item);
                                    setRevokeReason("");
                                  }}
                                >
                                  <BanIcon /> Revoke
                                </Button>
                              </>
                            ) : item.status === "expired" || item.status === "revoked" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void handleRegenerate(item)}
                              >
                                {busy ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
                                Regenerate
                              </Button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                <CheckCircle2Icon className="size-3.5 text-emerald-600" /> Completed
                              </span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <InviteStaffDialog open={staffOpen} onOpenChange={setStaffOpen} onCreated={handleCreated} />
      <InviteDealerDialog open={dealerOpen} onOpenChange={setDealerOpen} onCreated={handleCreated} />
      <ShareInviteDialog invite={shareInvite} onClose={() => setShareInvite(null)} />

      <Dialog open={!!revokeTarget} onOpenChange={(o) => !o && setRevokeTarget(null)}>
        <DialogContent closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>Revoke Invitation</DialogTitle>
            <DialogDescription>
              Revoking invalidates the invitation link for{" "}
              <span className="font-medium text-foreground">{revokeTarget?.email}</span> immediately so it can no longer
              be accepted.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-1.5">
            <Label htmlFor="revoke-reason">Reason (optional)</Label>
            <Input
              id="revoke-reason"
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="e.g. Wrong email or role changed"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRevokeTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={actionBusyId === revokeTarget?.id}
              onClick={() => void confirmRevoke()}
            >
              {actionBusyId === revokeTarget?.id ? <Loader2Icon className="animate-spin" /> : <BanIcon />}
              Revoke Invitation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PortalPage>
  );
}
