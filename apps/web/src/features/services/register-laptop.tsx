"use client";

import { problemSummary } from "@lsc/constants";
import type { ServiceJobDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { ArrowLeftIcon, CheckCircle2Icon, CopyIcon, ExternalLinkIcon, PlusIcon, ReceiptIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PortalPage } from "@/components/app/page";
import { SchemaForm, type FieldDef } from "@/components/app/schema-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useOptions, useReady } from "@/features/admin/operations";
import { CustomerPicker, type PickedCustomer } from "@/features/customers/customer-picker";
import { WhatsAppButton } from "@/features/repairs/whatsapp";
import { RepairPhotos } from "@/features/services/repair-photos";
import { useCommand } from "@/hooks/use-command";
import { useLiveDoc } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";

const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random().toString(36).slice(2)}`).replace(/-/g, "");

type Created = { serviceId: string; code: string; repairId: string | null; duplicate: boolean };

/**
 * Register a customer's laptop at the counter: customer, mobile, laptop, problem, optional estimate
 * and status. One tap saves it with the next Repair ID (RLR-101, RLR-102, …); then the owner can
 * open WhatsApp with the "Received" message ready to send. Prefill with ?name=&phone=.
 */
export function RegisterLaptopPage({ basePath, backHref }: { basePath: string; backHref: string }) {
  const { t } = useI18n();
  const params = useSearchParams();
  const o = useOptions();
  const [requestId, setRequestId] = useState(newId);
  const [created, setCreated] = useState<Created | null>(null);
  const [picked, setPicked] = useState<PickedCustomer | null>(null);
  const { run } = useCommand<Created>("createWalkInService", { success: (d) => t("register.saved", { id: d.repairId ?? d.code }) });

  const stages = S.INITIAL_REPAIR_STAGES.map((s) => ({ value: s, label: t(`repairs.stages.${s}`) }));
  const fields: FieldDef[] = [
    { name: "_customer", label: t("register.customerSection"), type: "heading" },
    { name: "customer.name", label: t("fields.customerName"), type: "text", required: true, placeholder: t("register.namePlaceholder") },
    { name: "customer.phone", label: t("fields.mobile"), type: "phone", required: true },
    { name: "_laptop", label: t("register.laptopSection"), type: "heading" },
    { name: "laptop.brand", label: t("fields.brand"), type: "select", options: o.brands, required: true },
    { name: "laptop.model", label: t("fields.model"), type: "text", required: true, placeholder: t("register.modelPlaceholder") },
    { name: "problems", label: t("problems.label"), type: "problems", wide: true },
    { name: "problemDescription", label: t("problems.details"), type: "textarea", wide: true, placeholder: t("register.problemPlaceholder") },
    { name: "estimatedAmountPaise", label: t("register.estimateOptional"), type: "money" },
    { name: "initialStage", label: t("register.status"), type: "select", options: stages, required: true },
    { name: "intake.chargerReceived", label: t("intake.charger"), type: "switch" },
    { name: "intake.bagReceived", label: t("intake.bag"), type: "switch" },
    // Photos are taken before the repair exists, so they go to a pending folder keyed by this request.
    { name: "intake.photos", label: t("intake.photos"), type: "files", accept: "image", maxFiles: 12, folder: `customers/pending/${requestId}/intake`, wide: true },
  ];

  if (created) return <RegisteredCard created={created} basePath={basePath} onAnother={() => { setCreated(null); setPicked(null); setRequestId(newId()); }} />;

  return (
    <PortalPage
      title={t("register.title")}
      description={t("register.description")}
      actions={<Button asChild variant="ghost"><Link href={backHref}><ArrowLeftIcon /> {t("common.back")}</Link></Button>}
    >
      <Card className="animate-card-enter mx-auto w-full max-w-3xl">
        <CardContent className="space-y-4 p-4 sm:p-6">
          <CustomerPicker picked={picked} onPick={setPicked} />
          <SchemaForm
            key={`${requestId}-${picked?.id ?? "new"}`}
            testId="register-laptop-form"
            columns={2}
            fields={fields}
            schema={S.createWalkInServiceSchema}
            submitLabel={t("register.submit")}
            extra={{ clientRequestId: requestId }}
            initial={{
              "customer.name": picked?.name ?? params?.get("name") ?? "",
              "customer.phone": picked ? picked.phone.replace(/^\+91/, "") : (params?.get("phone") ?? ""),
              initialStage: "received",
              problems: [],
              "intake.chargerReceived": false,
              "intake.bagReceived": false,
              "intake.photos": [],
            }}
            transform={(input) => ({
              ...input,
              // WhatsApp messages are opened by the owner (Click-to-Chat), never sent automatically.
              customer: { ...(input.customer as Record<string, unknown>), preferredLocale: "en", whatsappConsent: true },
            })}
            onSubmit={async (input) => {
              const res = await run(input);
              if (res.ok) {
                setCreated(res.data);
                return undefined;
              }
              return res.error.fieldErrors;
            }}
          />
        </CardContent>
      </Card>
    </PortalPage>
  );
}

/** Success screen: the new Repair ID, then WhatsApp / open repair / optional invoice / register another. */
function RegisteredCard({ created, basePath, onAnother }: { created: Created; basePath: string; onAnother: () => void }) {
  const { t } = useI18n();
  const { has } = useReady();
  const job = useLiveDoc<ServiceJobDoc>(`serviceJobs/${created.serviceId}`, [created.serviceId]);
  const id = created.repairId ?? created.code;
  const invoiceBase = basePath.startsWith("/staff") ? "/staff/invoices/new" : "/admin/invoices/new";
  const invoiceHref = job.data
    ? `${invoiceBase}?${new URLSearchParams({
        serviceId: created.serviceId,
        customerName: job.data.customerName,
        customerPhone: job.data.customerPhone,
        brand: job.data.laptop.brand,
        model: job.data.laptop.model,
        item: problemSummary(job.data.problems, job.data.problemDescription) || `${job.data.laptop.brand} ${job.data.laptop.model} repair`,
        ...(job.data.estimatedAmountPaise ? { amount: (job.data.estimatedAmountPaise / 100).toFixed(2) } : {}),
      }).toString()}`
    : invoiceBase;
  return (
    <PortalPage title={t("register.title")}>
      <Card className="animate-card-enter mx-auto w-full max-w-xl overflow-hidden" data-testid="register-success">
        <div className="bg-success-soft/60 px-6 py-6 text-center">
          <CheckCircle2Icon className="mx-auto size-12 text-success" />
          <p className="mt-2 text-lg font-semibold">{created.duplicate ? t("register.alreadySaved") : t("register.successTitle")}</p>
          <p className="mt-3 text-xs tracking-wide text-muted-foreground uppercase">{t("fields.repairId")}</p>
          <button
            type="button"
            className="mt-1 inline-flex items-center gap-2 font-mono text-3xl font-bold text-primary"
            onClick={() => void navigator.clipboard?.writeText(id).then(() => toast.success(t("dprofile.copied")))}
            data-testid="register-repair-id"
          >
            {id} <CopyIcon className="size-4 text-muted-foreground" />
          </button>
        </div>
        <CardContent className="space-y-3 p-5">
          {job.data ? (
            <>
              <p className="text-center text-sm text-muted-foreground">{job.data.customerName} · {job.data.laptop.brand} {job.data.laptop.model}</p>
              <WhatsAppButton job={job.data} serviceId={created.serviceId} size="lg" className="h-12 w-full text-base" label={t("register.sendWhatsApp")} />
            </>
          ) : (
            <div className="skeleton-shimmer h-12 rounded-md bg-muted" />
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button asChild variant="outline" size="lg">
              <Link href={`${basePath}/${created.serviceId}`}><ExternalLinkIcon /> {t("register.openRepair")}</Link>
            </Button>
            <Button variant="outline" size="lg" onClick={onAnother} data-testid="register-another">
              <PlusIcon /> {t("register.another")}
            </Button>
          </div>
          {has("invoices.create") ? (
            <Button asChild variant="ghost" size="sm" className="w-full" data-testid="register-optional-invoice">
              <Link href={invoiceHref}><ReceiptIcon /> Create invoice (optional)</Link>
            </Button>
          ) : null}
        </CardContent>
      </Card>
      {/* Photos taken while registering show here right away (live), and more can be added. */}
      <div className="animate-card-enter mx-auto mt-4 w-full max-w-xl">
        <RepairPhotos serviceId={created.serviceId} canAdd />
      </div>
    </PortalPage>
  );
}
