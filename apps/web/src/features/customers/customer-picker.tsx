"use client";

import { CheckCircle2Icon, Loader2Icon, SearchIcon, UserIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Money } from "@/components/app/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { runCommand } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { formatDate, formatPhone } from "@/lib/utils/format";

export interface PickedCustomer {
  id: string;
  code: string;
  name: string;
  phone: string;
  repairs: number;
}

interface History {
  customer: PickedCustomer;
  repairs: { serviceId: string; repairId: string; laptop: string; status: string; atMs: number }[];
  invoices: { invoiceId: string; code: string; totalPaise: number; balancePaise: number; atMs: number }[];
  invoiceBalancePaise: number;
}

/**
 * Search existing customers by name, mobile number or customer ID before creating an order.
 * Picking one fills the form with the saved name and mobile, so no duplicate profile is made
 * (the server also matches customers by mobile number).
 */
function searchable(term: string, digits: string) {
  if (term.length < 2) return false;
  const numeric = digits.length > 0 && digits.length === term.replace(/[\s+-]/g, "").length;
  return !numeric || digits.length >= 4;
}

export function CustomerPicker({ picked, onPick, className }: { picked: PickedCustomer | null; onPick: (c: PickedCustomer | null) => void; className?: string }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  // Results and history remember which search / customer they belong to, so stale ones are never shown.
  const [found, setFound] = useState<{ term: string; rows: PickedCustomer[] | null; error: string | null } | null>(null);
  const [loaded, setLoaded] = useState<{ id: string; data: History } | null>(null);
  const seq = useRef(0);

  // Search 350 ms after typing stops (fewer reads than searching on every key).
  useEffect(() => {
    const term = q.trim();
    const digits = term.replace(/\D/g, "");
    if (!searchable(term, digits)) return;
    const id = ++seq.current;
    const timer = setTimeout(async () => {
      setBusy(true);
      const res = await runCommand<{ customers: PickedCustomer[] }>("searchCustomers", { q: term });
      if (id !== seq.current) return;
      setBusy(false);
      setFound(res.ok ? { term, rows: res.data.customers, error: null } : { term, rows: null, error: res.error.message });
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    if (!picked) return;
    let live = true;
    void runCommand<History>("getCustomerHistory", { customerId: picked.id }).then((res) => {
      if (live && res.ok) setLoaded({ id: picked.id, data: res.data });
    });
    return () => {
      live = false;
    };
  }, [picked]);

  const term = q.trim();
  const current = found && found.term === term && searchable(term, term.replace(/\D/g, "")) ? found : null;
  const results = current?.rows ?? null;
  const error = current?.error ?? null;
  const history = picked && loaded?.id === picked.id ? loaded.data : null;

  if (picked) {
    return (
      <div className={cn("space-y-3 rounded-xl border border-success/40 bg-success-soft/40 p-3", className)} data-testid="customer-picked">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2">
            <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-success" />
            <div className="min-w-0">
              <p className="font-semibold">{picked.name}</p>
              <p className="text-sm text-muted-foreground">{formatPhone(picked.phone)} · {picked.code}</p>
            </div>
          </div>
          <Button type="button" size="sm" variant="ghost" onClick={() => onPick(null)} data-testid="customer-picked-clear"><XIcon /> Change</Button>
        </div>
        {history ? (
          history.repairs.length || history.invoices.length ? (
            <div className="space-y-2 text-sm">
              {history.repairs.length ? (
                <div>
                  <p className="mb-1 text-xs font-semibold text-muted-foreground uppercase">Previous repairs ({picked.repairs})</p>
                  <ul className="space-y-1">
                    {history.repairs.map((r) => (
                      <li key={r.serviceId} className="flex justify-between gap-2"><span className="min-w-0 truncate"><span className="font-mono text-primary">{r.repairId}</span> · {r.laptop}</span><span className="shrink-0 text-xs text-muted-foreground">{r.atMs ? formatDate(new Date(r.atMs)) : ""}</span></li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {history.invoices.length ? (
                <div>
                  <p className="mb-1 text-xs font-semibold text-muted-foreground uppercase">Invoices</p>
                  <ul className="space-y-1">
                    {history.invoices.map((i) => (
                      <li key={i.invoiceId} className="flex justify-between gap-2"><span>{i.code} · <Money paise={i.totalPaise} /></span>{i.balancePaise > 0 ? <span className="text-xs font-medium text-warning">Due <Money paise={i.balancePaise} /></span> : <span className="text-xs text-success">Paid</span>}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {history.invoiceBalancePaise > 0 ? <p className="text-sm font-semibold text-warning">Total unpaid: <Money paise={history.invoiceBalancePaise} /></p> : null}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No earlier orders.</p>
          )
        ) : (
          <div className="skeleton-shimmer h-10 rounded-md bg-muted" />
        )}
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", className)} data-testid="customer-picker">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find customer: name, mobile or ID" className="pl-9" aria-label="Search existing customer" data-testid="customer-search" />
        {busy ? <Loader2Icon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" /> : null}
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {results ? (
        results.length ? (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border" data-testid="customer-results">
            {results.map((c) => (
              <li key={c.id}>
                <button type="button" className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none" onClick={() => { onPick(c); setQ(""); setFound(null); }}>
                  <UserIcon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span><span className="block text-xs text-muted-foreground">{formatPhone(c.phone)} · {c.code}</span></span>
                  <span className="shrink-0 text-xs text-muted-foreground">{c.repairs} repair{c.repairs === 1 ? "" : "s"}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No customer found — fill the details below to add a new one.</p>
        )
      ) : null}
    </div>
  );
}
