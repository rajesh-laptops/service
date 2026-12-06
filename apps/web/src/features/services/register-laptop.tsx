"use client";

import type { StaffProfile } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { PortalPage } from "@/components/app/page";
import { SchemaForm, type FieldDef } from "@/components/app/schema-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useOptions, useReady } from "@/features/admin/operations";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";

const newId = () => (globalThis.crypto?.randomUUID?.() ?? String(Date.now())).replace(/-/g, "");

/**
 * Full-screen "Register a laptop": customer details, laptop details, the problem, a quick condition
 * check and photos, in one simple page that works well on a phone. Creates the repair job and opens it.
 * Prefill from a customer profile with ?name=&phone=&email=.
 */
export function RegisterLaptopPage({ basePath, backHref }: { basePath: string; backHref: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const o = useOptions();
  const { ready, has, profile } = useReady();
  const canAssign = profile?.role === "admin" || has("services.assign");
  const staff = useLiveCollection<StaffProfile>(ready && canAssign ? "staffProfiles" : null, [], [ready, canAssign]);
  const [requestId, setRequestId] = useState(newId);
  const { run } = useCommand<{ code: string; serviceId: string }>("createWalkInService", { success: (d) => t("services.toasts.created", { code: d.code }) });
  const cond = ["good", "minor_wear", "damaged", "not_working", "not_checked"].map((v) => ({ value: v, label: t(`intake.conditions.${v}` as TranslationKey) }));

  const fields: FieldDef[] = [
    { name: "_customer", label: t("register.customerSection"), type: "heading", description: t("register.customerHint") },
    { name: "customer.name", label: t("fields.customerName"), type: "text", required: true },
    { name: "customer.phone", label: t("fields.mobile"), type: "phone", required: true },
    { name: "customer.email", label: t("register.emailOptional"), type: "email" },
    { name: "customer.preferredLocale", label: t("fields.language"), type: "select", options: o.locales, required: true },
    { name: "customer.whatsappConsent", label: t("register.whatsappUpdates"), type: "switch", wide: true },

    { name: "_laptop", label: t("register.laptopSection"), type: "heading" },
    { name: "laptop.brand", label: t("fields.brand"), type: "select", options: o.brands, required: true },
    { name: "laptop.model", label: t("fields.model"), type: "text", required: true, placeholder: t("register.modelPlaceholder") },
    { name: "laptop.serialNumber", label: t("register.serialOptional"), type: "text" },
    { name: "intake.chargerReceived", label: t("intake.charger"), type: "switch" },
    { name: "intake.bagReceived", label: t("intake.bag"), type: "switch" },
    { name: "intake.otherAccessories", label: t("intake.otherAccessories"), type: "text" },

    { name: "_problem", label: t("register.problemSection"), type: "heading" },
    { name: "problemCategory", label: t("fields.category"), type: "select", options: o.categories, required: true },
    { name: "problemDescription", label: t("register.problemDescription"), type: "textarea", required: true, wide: true, placeholder: t("register.problemPlaceholder") },

    { name: "_condition", label: t("register.conditionSection"), type: "heading", description: t("register.conditionHint") },
    { name: "intake.powerCondition", label: t("intake.power"), type: "select", required: true, options: ["powers_on", "no_power", "intermittent", "not_checked"].map((v) => ({ value: v, label: t(`intake.powerOptions.${v}` as TranslationKey) })) },
    { name: "intake.screenCondition", label: t("intake.screen"), type: "select", options: cond, required: true },
    { name: "intake.bodyCondition", label: t("intake.body"), type: "select", options: cond, required: true },
    { name: "intake.keyboardCondition", label: t("intake.keyboard"), type: "select", options: cond, required: true },
    { name: "intake.visibleDamage", label: t("intake.visibleDamage"), type: "text", wide: true },
    { name: "intake.photos", label: t("intake.photos"), type: "files", folder: `customers/pending/${requestId}/intake`, wide: true },

    ...(canAssign
      ? ([
          { name: "_assign", label: t("register.assignSection"), type: "heading" },
          { name: "assignedTechnicianId", label: t("fields.technician"), type: "select", options: (staff.data ?? []).filter((s) => s.status === "active").map((s) => ({ value: s.id, label: s.name })) },
        ] as FieldDef[])
      : []),
    { name: "intake.customerAcknowledged", label: t("intake.acknowledged"), type: "checkbox", wide: true },
  ];

  return (
    <PortalPage
      title={t("register.title")}
      description={t("register.description")}
      actions={<Button asChild variant="ghost"><Link href={backHref}><ArrowLeftIcon /> {t("common.back")}</Link></Button>}
    >
      <Card className="animate-card-enter">
        <CardContent className="p-4 sm:p-6">
          <SchemaForm
            key={requestId}
            testId="register-laptop-form"
            columns={2}
            fields={fields}
            schema={S.createWalkInServiceSchema}
            submitLabel={t("register.submit")}
            extra={{ clientRequestId: requestId }}
            initial={{
              "customer.name": params?.get("name") ?? "",
              "customer.phone": params?.get("phone") ?? "",
              "customer.email": params?.get("email") ?? "",
              "customer.preferredLocale": params?.get("lang") ?? "en",
              "customer.whatsappConsent": true,
              "intake.powerCondition": "powers_on",
              "intake.screenCondition": "good",
              "intake.bodyCondition": "good",
              "intake.keyboardCondition": "good",
              "intake.chargerReceived": false,
              "intake.bagReceived": false,
            }}
            transform={(input) => {
              // One problem box for staff; the intake record gets the same words as "reported issue",
              // the overall device condition follows the screen/body/keyboard checks, and a staff
              // member registering a laptop is assigned to it automatically.
              const intake = (input.intake ?? {}) as Record<string, unknown>;
              const worst = ["not_working", "damaged", "minor_wear", "good"].find((c) => [intake.screenCondition, intake.bodyCondition, intake.keyboardCondition].includes(c)) ?? "not_checked";
              return {
                ...input,
                assignedTechnicianId: input.assignedTechnicianId ?? (profile?.role === "staff" ? profile.uid : undefined),
                intake: { ...intake, deviceCondition: worst, customerReportedIssue: input.problemDescription },
              };
            }}
            onSubmit={async (input) => {
              const res = await run(input);
              if (res.ok) {
                setRequestId(newId());
                router.push(`${basePath}/${res.data.serviceId}`);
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
