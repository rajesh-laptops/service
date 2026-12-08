"use client";

import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { PortalPage } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminInvoices } from "@/features/admin/business";
import { useReady } from "@/features/admin/operations";
import { InvoiceHistory } from "./invoices";

/** Admin: product & laptop-sale invoices (new) alongside the existing repair invoices. */
export function AdminInvoicesHub() {
  const { has } = useReady();
  return (
    <PortalPage title="Invoices" description="Product, accessory and refurbished laptop invoices, plus repair invoices." actions={has("invoices.create") ? <Button asChild data-testid="invoice-new"><Link href="/admin/invoices/new"><PlusIcon /> New invoice</Link></Button> : null}>
      <Tabs defaultValue="sales">
        <TabsList><TabsTrigger value="sales">Product &amp; sales invoices</TabsTrigger><TabsTrigger value="repairs">Repair invoices</TabsTrigger></TabsList>
        <TabsContent value="sales" className="mt-4"><InvoiceHistory newHref="/admin/invoices/new" embedded /></TabsContent>
        <TabsContent value="repairs" className="mt-4"><AdminInvoices embedded /></TabsContent>
      </Tabs>
    </PortalPage>
  );
}
