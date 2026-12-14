"use client";

import type { ServiceStatus } from "@lsc/constants";
import * as S from "@lsc/validation";
import { ArchiveIcon, ArchiveRestoreIcon, ChevronRightIcon, Trash2Icon, PencilIcon, ReceiptIcon, SearchIcon, UserPlusIcon, UsersIcon, WrenchIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { Money } from "@/components/app/money";
import { PortalPage } from "@/components/app/page";
import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/features/auth/auth-provider";
import { CustomerStatusBadge } from "@/features/repairs/customer-status";
import { runCommand } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { formatDate, formatPhone } from "@/lib/utils/format";
import { CustomerContactActions, CustomerPhoneWithActions } from "./customer-contact-actions";
import { CustomerWhatsAppButton } from "./customer-whatsapp";

type Portal = "admin" | "staff";

interface Row {
  id: string;
  code: string;
  name: string;
  phone: string;
  repairs: number;
}

export interface CustomerProfileData {
  customer: { id: string; code: string; name: string; phone: string; email: string | null; notes: string | null; repairs: number; createdAtMs: number; archived?: boolean; archivedReason?: string | null };
  repairs: { serviceId: string; repairId: string; laptop: string; status: string; chargesPaise: number; paidPaise: number; atMs: number }[];
  invoices: { invoiceId: string; kind: "counter" | "repair"; code: string; totalPaise: number; paidPaise: number; balancePaise: number; atMs: number }[];
  invoiceBalancePaise: number;
}

const routes = (portal: Portal) => ({
  repairNew: portal === "admin" ? "/admin/services/new" : "/staff/repair/new",
  repair: (id: string) => (portal === "admin" ? `/admin/services/${id}` : `/staff/job-details/${id}`),
  invoiceNew: `/${portal}/invoices/new`,
  invoices: `/${portal}/invoices`,
});

function useCanUseCustomers() {
  const { profile } = useAuth();
  if (!profile) return { ready: false, allowed: false, isAdmin: false, canArchive: false };
  const isAdmin = profile.role === "admin";
  const p = (profile.permissions ?? []) as readonly string[];
  return {
    ready: true,
    isAdmin,
    allowed: isAdmin || (profile.role === "staff" && (p.includes("customers.view") || p.includes("services.create") || p.includes("invoices.create"))),
    canArchive: isAdmin || (profile.role === "staff" && p.includes("customers.manage")),
  };
}

/**
 * Archive / reactivate / delete. Archive hides the customer and keeps every record. Delete is
 * admin-only and only offered when the customer has no repairs, bookings, invoices, payments or login.
 */
function CustomerRecordActions({ c, isAdmin, canArchive, onChanged, onDeleted }: { c: CustomerProfileData["customer"]; isAdmin: boolean; canArchive: boolean; onChanged: () => void; onDeleted: () => void }) {
  const [links, setLinks] = useState<{ id: string; linked: string[] } | null>(null);
  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    void runCommand<{ linked: string[] }>("getCustomerLinks", { customerId: c.id }).then((res) => {
      if (live && res.ok) setLinks({ id: c.id, linked: res.data.linked });
    });
    return () => {
      live = false;
    };
  }, [c.id, isAdmin]);
  if (!canArchive) return null;
  const known = links?.id === c.id ? links : null;
  return (
    <section className="space-y-2 rounded-xl border border-dashed border-border p-3" data-testid="customer-record-actions">
      <h3 className="text-sm font-semibold">Customer record</h3>
      <div className="flex flex-wrap gap-2">
        {c.archived ? (
          <CommandButton command="restoreCustomer" input={{ customerId: c.id }} label={<><ArchiveRestoreIcon /> Reactivate</>} variant="outline" success="Customer reactivated" onDone={onChanged} testId="customer-restore" />
        ) : (
          <ActionDialog
            command="archiveCustomer"
            title={`Archive ${c.name}?`}
            description="They are hidden from the customer list and search. Repairs, invoices and payments are kept. You can reactivate them any time, and they come back automatically if they visit again."
            triggerLabel={<><ArchiveIcon /> Archive</>}
            triggerVariant="outline"
            triggerTestId="customer-archive"
            schema={S.archiveCustomerSchema}
            extra={{ customerId: c.id }}
            success="Customer archived"
            onDone={onChanged}
            fields={[{ name: "reason", label: "Reason", type: "text", required: true }]}
          />
        )}
        {isAdmin && known?.linked.length === 0 ? (
          <ActionDialog
            command="deleteCustomer"
            title={`Delete ${c.name} permanently?`}
            description="This customer has no repairs, bookings, invoices or payments. The record will be removed and can't be undone."
            triggerLabel={<><Trash2Icon /> Delete</>}
            triggerVariant="ghost"
            triggerTestId="customer-delete"
            schema={S.deleteCustomerSchema}
            extra={{ customerId: c.id }}
            success="Customer deleted"
            onDone={onDeleted}
            fields={[{ name: "reason", label: "Reason (e.g. added by mistake)", type: "text", required: true }]}
          />
        ) : null}
      </div>
      {isAdmin && known && known.linked.length > 0 ? <p className="text-xs text-muted-foreground" data-testid="customer-delete-blocked">Can&apos;t be deleted: has {known.linked.join(", ")}. Archive keeps their history.</p> : null}
    </section>
  );
}

/** Add customer: the mobile number is unique, so an existing customer is opened instead of a duplicate. */
export function AddCustomerDialog({ onSaved }: { onSaved: (id: string) => void }) {
  return (
    <ActionDialog<{ customerId: string; duplicate: boolean }>
      command="createCustomer"
      title="Add customer"
      description="If this mobile number is already saved, the existing customer opens instead."
      triggerLabel={<><UserPlusIcon /> Add customer</>}
      triggerSize="default"
      triggerTestId="customer-add"
      schema={S.createCustomerSchema}
      success={(d) => (d.duplicate ? "This customer is already saved — opened their profile." : "Customer added")}
      onDone={(d) => onSaved(d.customerId)}
      fields={[
        { name: "name", label: "Full name", type: "text", required: true },
        { name: "phone", label: "Mobile", type: "phone", required: true },
        { name: "email", label: "Email (optional)", type: "text" },
        { name: "notes", label: "Notes (optional)", type: "textarea" },
      ]}
    />
  );
}

/** Edit name, email and notes (admins can also change the mobile number). */
export function EditCustomerDialog({ customer, isAdmin, onSaved }: { customer: CustomerProfileData["customer"]; isAdmin: boolean; onSaved: () => void }) {
  return (
    <ActionDialog
      command="updateCustomer"
      title="Edit customer"
      triggerLabel={<><PencilIcon /> Edit</>}
      triggerVariant="outline"
      triggerTestId="customer-edit"
      schema={S.updateCustomerSchema}
      extra={{ customerId: customer.id }}
      success="Customer updated"
      onDone={onSaved}
      // An emptied box clears the saved value.
      transform={(v) => ({ ...v, email: v.email || null, notes: v.notes || null })}
      initial={{ name: customer.name, email: customer.email ?? "", notes: customer.notes ?? "", ...(isAdmin ? { phone: customer.phone.replace(/^\+91/, "") } : {}) }}
      fields={[
        { name: "name", label: "Full name", type: "text", required: true },
        ...(isAdmin ? [{ name: "phone", label: "Mobile", type: "phone" as const, required: true }] : []),
        { name: "email", label: "Email (optional)", type: "text" },
        { name: "notes", label: "Notes (optional)", type: "textarea" },
      ]}
    />
  );
}

/** Contact details, previous repairs, invoices and unpaid balance for one customer (same view for admin and staff). */
export function CustomerProfileView({ data, portal, isAdmin, canArchive = false, onChanged, onDeleted }: { data: CustomerProfileData; portal: Portal; isAdmin: boolean; canArchive?: boolean; onChanged: () => void; onDeleted?: () => void }) {
  const [waOpen, setWaOpen] = useState(false);
  const r = routes(portal);
  const c = data.customer;
  const prefill = new URLSearchParams({ name: c.name, phone: c.phone.replace(/^\+91/, "") }).toString();
  return (
    <div className="space-y-4" data-testid="customer-profile">
      {c.archived ? <p className="rounded-xl bg-warning-soft px-3 py-2 text-sm" data-testid="customer-archived-banner">Archived{c.archivedReason ? `: ${c.archivedReason}` : ""}. Hidden from the list and search.</p> : null}
      <div className="flex flex-wrap gap-2">
        <CustomerWhatsAppButton data={data} openExternal={waOpen} onOpenExternalChange={setWaOpen} />
        <Button asChild size="sm"><Link href={`${r.repairNew}?${prefill}`}><WrenchIcon /> Register repair</Link></Button>
        <Button asChild size="sm" variant="outline"><Link href={`${r.invoiceNew}?${new URLSearchParams({ customerName: c.name, customerPhone: c.phone }).toString()}`}><ReceiptIcon /> Create invoice</Link></Button>
        <EditCustomerDialog customer={c} isAdmin={isAdmin} onSaved={onChanged} />
      </div>
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3 text-sm sm:grid-cols-2">
        <div className="sm:col-span-2">
          <span className="text-muted-foreground">Mobile</span>
          <div className="mt-1">
            <CustomerPhoneWithActions
              phone={c.phone}
              customerName={c.name}
              onWhatsAppClick={() => setWaOpen(true)}
              size="md"
              testIdPrefix="customer-profile-contact"
              phoneClassName="text-sm font-medium text-foreground"
            />
          </div>
        </div>
        <p><span className="text-muted-foreground">Customer ID</span><br /><span className="font-mono font-medium">{c.code}</span></p>
        <p><span className="text-muted-foreground">Email</span><br />{c.email ?? "—"}</p>
        <p><span className="text-muted-foreground">Customer since</span><br />{c.createdAtMs ? formatDate(new Date(c.createdAtMs)) : "—"}</p>
        {c.notes ? <p className="sm:col-span-2"><span className="text-muted-foreground">Notes</span><br />{c.notes}</p> : null}
      </div>
      <div className={cn("flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold", data.invoiceBalancePaise > 0 ? "bg-warning-soft text-foreground" : "bg-success-soft/60")} data-testid="customer-balance">
        <span>Unpaid balance</span>
        <Money paise={data.invoiceBalancePaise} />
      </div>
      <section>
        <h3 className="mb-2 text-sm font-semibold">Repairs ({data.repairs.length})</h3>
        {data.repairs.length ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {data.repairs.map((j) => (
              <li key={j.serviceId}>
                <Link href={r.repair(j.serviceId)} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm hover:bg-muted/50 sm:flex-nowrap sm:gap-3">
                  <span className="font-mono text-xs font-semibold text-primary">{j.repairId}</span>
                  <span className="min-w-0 flex-1 truncate">{j.laptop}</span>
                  <CustomerStatusBadge status={j.status as ServiceStatus} />
                  {j.chargesPaise > j.paidPaise ? <span className="text-xs font-medium text-warning">Due <Money paise={j.chargesPaise - j.paidPaise} /></span> : null}
                  <span className="text-xs text-muted-foreground">{j.atMs ? formatDate(new Date(j.atMs)) : ""}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No repairs yet.</p>}
      </section>
      <section>
        <h3 className="mb-2 text-sm font-semibold">Invoices ({data.invoices.length})</h3>
        {data.invoices.length ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {data.invoices.map((i) => (
              <li key={`${i.kind}-${i.invoiceId}`} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <a className="font-mono text-xs font-semibold text-primary hover:underline" href={i.kind === "counter" ? `/api/product-invoices/${i.invoiceId}` : `/api/invoices/${i.invoiceId}`} target="_blank" rel="noreferrer">{i.code}</a>
                <span className="flex-1 text-xs text-muted-foreground">{i.atMs ? formatDate(new Date(i.atMs)) : ""}</span>
                <Money paise={i.totalPaise} />
                {i.balancePaise > 0 ? <Badge tone="warning">Due <Money paise={i.balancePaise} /></Badge> : <Badge tone="success">Paid</Badge>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No invoices yet.</p>}
      </section>
      <CustomerRecordActions c={c} isAdmin={isAdmin} canArchive={canArchive} onChanged={onChanged} onDeleted={onDeleted ?? onChanged} />
    </div>
  );
}

/**
 * Customers page shared by admin and staff: newest customers, search by name / mobile / customer ID,
 * a full profile (contact, repairs, invoices, unpaid balance), add and edit. Uses the same customer
 * records as the rest of the app; permissions are checked on the server for every action.
 */
export function CustomersPage({ portal }: { portal: Portal }) {
  const { ready, allowed, isAdmin, canArchive } = useCanUseCustomers();
  const [showArchived, setShowArchived] = useState(false);
  const [q, setQ] = useState("");
  const [list, setList] = useState<{ key: string; rows: Row[] | null; error: string | null } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [profile, setProfile] = useState<{ id: string; tick: number; data: CustomerProfileData | null; error: string | null } | null>(null);
  const [tick, setTick] = useState(0);

  const term = q.trim();
  const digits = term.replace(/\D/g, "");
  const numeric = digits.length > 0 && digits.length === term.replace(/[\s+-]/g, "").length;
  const searching = term.length >= 2 && (!numeric || digits.length >= 4);
  const key = searching ? `s:${term}:${tick}` : `l:${showArchived ? "a" : "n"}:${tick}`;

  useEffect(() => {
    if (!allowed) return;
    let live = true;
    const timer = setTimeout(async () => {
      const res = searching
        ? await runCommand<{ customers: Row[] }>("searchCustomers", { q: term })
        : await runCommand<{ customers: Row[] }>("listCustomers", { limit: 30, archived: showArchived });
      if (live) setList(res.ok ? { key, rows: res.data.customers, error: null } : { key, rows: null, error: res.error.message });
    }, searching ? 350 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [allowed, key, searching, term, showArchived]);

  useEffect(() => {
    if (!openId) return;
    let live = true;
    void runCommand<CustomerProfileData>("getCustomerHistory", { customerId: openId }).then((res) => {
      if (live) setProfile(res.ok ? { id: openId, tick, data: res.data, error: null } : { id: openId, tick, data: null, error: res.error.message });
    });
    return () => {
      live = false;
    };
  }, [openId, tick]);

  const current = list?.key === key ? list : null;
  const shown = profile?.id === openId && profile?.tick === tick ? profile : null;

  return (
    <PortalPage title="Customers" actions={allowed ? <AddCustomerDialog onSaved={(id) => { setTick((n) => n + 1); setOpenId(id); }} /> : null}>
      {!ready ? null : !allowed ? (
        <Card><EmptyState icon={UsersIcon} title="You don't have access to customers" description="Ask the admin to give you access." /></Card>
      ) : (
        <div className="space-y-3" data-testid="customers-page">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find customer: name, mobile or ID" className="pl-9" aria-label="Search customers" data-testid="customers-search" />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{searching ? "Search results" : showArchived ? "Archived customers" : "Newest customers"}</span>
            {canArchive && !searching ? (
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => setShowArchived((v) => !v)} data-testid="customers-archived-toggle">
                {showArchived ? "Show active" : "Show archived"}
              </button>
            ) : null}
            {portal === "admin" ? <Link href="/admin/customers/all" className="font-medium text-primary hover:underline">All customers table (export)</Link> : null}
          </div>
          <Card>
            <CardContent className="p-0">
              {!current ? (
                <div className="space-y-2 p-3">{Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton-shimmer h-12 rounded-lg bg-muted" />)}</div>
              ) : current.error ? (
                <p className="p-4 text-sm text-destructive">{current.error}</p>
              ) : !current.rows?.length ? (
                <EmptyState size="compact" icon={UsersIcon} title={searching ? "No customer found" : "No customers yet"} description={searching ? "Check the spelling or add them as a new customer." : undefined} />
              ) : (
                <ul className="divide-y divide-border" data-testid="customers-list">
                  {current.rows.map((c) => (
                    <li key={c.id} className="flex items-center gap-2 px-3 py-2.5 transition-colors hover:bg-muted/50 sm:gap-3 sm:px-4">
                      <button
                        type="button"
                        onClick={() => setOpenId(c.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:rounded-lg"
                        data-testid={`customer-row-${c.id}`}
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">{c.name.slice(0, 1).toUpperCase()}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{c.name}</span>
                          <span className="block truncate font-mono text-xs text-muted-foreground">{formatPhone(c.phone)} · {c.code}</span>
                        </span>
                        <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{c.repairs} repair{c.repairs === 1 ? "" : "s"}</span>
                      </button>
                      <CustomerContactActions phone={c.phone} customerName={c.name} size="sm" testIdPrefix={`customer-row-${c.id}`} />
                      <button
                        type="button"
                        onClick={() => setOpenId(c.id)}
                        aria-label={`Open ${c.name} profile`}
                        className="hidden shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground sm:inline-flex"
                      >
                        <ChevronRightIcon className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
      <Sheet open={!!openId} onOpenChange={(o) => { if (!o) setOpenId(null); }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{shown?.data?.customer.name ?? "Customer"}</SheetTitle>
            <SheetDescription>{shown?.data ? `${shown.data.customer.code} · ${formatPhone(shown.data.customer.phone)}` : "Loading…"}</SheetDescription>
          </SheetHeader>
          <SheetBody>
            {!shown ? (
              <div className="space-y-2">{Array.from({ length: 3 }, (_, i) => <div key={i} className="skeleton-shimmer h-16 rounded-lg bg-muted" />)}</div>
            ) : shown.error ? (
              <p className="text-sm text-destructive">{shown.error}</p>
            ) : (
              <CustomerProfileView data={shown.data!} portal={portal} isAdmin={isAdmin} canArchive={canArchive} onChanged={() => setTick((n) => n + 1)} onDeleted={() => { setOpenId(null); setTick((n) => n + 1); }} />
            )}
            {isAdmin && openId ? (
              <Button asChild variant="link" size="sm" className="mt-3 px-0"><Link href={`/admin/customers/${openId}`}>Open full profile (bookings &amp; payments)</Link></Button>
            ) : null}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </PortalPage>
  );
}
