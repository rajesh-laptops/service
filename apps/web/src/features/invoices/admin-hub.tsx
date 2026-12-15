"use client";

import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { PortalPage } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminInvoices } from "@/features/admin/business";
import { useReady } from "@/features/admin/operations";
import { InvoiceHistory } from "./invoices";

/**
 * The complete invoice module — product & laptop-sale invoices alongside repair invoices.
 * Used by the admin portal and (same screen, same live data) by the staff portal; what each
 * person can do is decided by their permissions, checked again on the server and in the rules.
 */
export function AdminInvoicesHub({ base = "/admin" }: { base?: "/admin" | "/staff" } = {}) {
  const { has } = useReady();
  const canSeeRepairInvoices = has("invoices.view");
  const serviceHref = (id: string) => (base === "/staff" ? `/staff/job-details/${id}` : `/admin/services/${id}`);
  return (
    <PortalPage title="Invoices" description="Product, accessory and refurbished laptop invoices, plus repair invoices." actions={has("invoices.create") ? <Button asChild data-testid="invoice-new"><Link href={`${base}/invoices/new`}><PlusIcon /> New invoice</Link></Button> : null}>
      <Tabs defaultValue="sales">
        <TabsList><TabsTrigger value="sales">Product &amp; sales invoices</TabsTrigger>{canSeeRepairInvoices ? <TabsTrigger value="repairs">Repair invoices</TabsTrigger> : null}</TabsList>
        <TabsContent value="sales" className="mt-4"><InvoiceHistory newHref={`${base}/invoices/new`} embedded /></TabsContent>
        {canSeeRepairInvoices ? <TabsContent value="repairs" className="mt-4"><AdminInvoices embedded serviceHref={serviceHref} /></TabsContent> : null}
      </Tabs>
    </PortalPage>
  );
}
