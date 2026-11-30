"use client";

import { STAFF_DESIGNATIONS } from "@lsc/constants";
import * as S from "@lsc/validation";
import { ArrowLeftIcon, CheckCircle2Icon, UserPlusIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PortalPage } from "@/components/app/page";
import { SchemaForm } from "@/components/app/schema-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useCommand } from "@/hooks/use-command";
import { useI18n } from "@/lib/i18n/provider";

/** Admin-only staff registration. The role is assigned by the server; there is no role input. */
export function RegisterStaff() {
  const { t } = useI18n();
  const [created, setCreated] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const { run } = useCommand<{ uid: string; email: string }>("registerStaffAccount", { success: t("staff.toasts.registered") });

  return (
    <PortalPage title={t("staff.registerTitle")} description={t("staff.registerHint")} actions={<Button asChild variant="ghost"><Link href="/admin/staff"><ArrowLeftIcon /> {t("common.back")}</Link></Button>}>
      <Card className="max-w-2xl">
        <CardContent className="pt-6">
          {created ? (
            <div className="space-y-4" data-testid="staff-registered">
              <p className="flex gap-2 rounded-md bg-success-soft px-3 py-3 text-sm text-success-soft-foreground"><CheckCircle2Icon className="size-5 shrink-0" />{t("staff.registeredBody", { email: created })}</p>
              <div className="flex gap-2">
                <Button onClick={() => { setCreated(null); setFormKey((k) => k + 1); }}><UserPlusIcon /> {t("staff.registerAnother")}</Button>
                <Button asChild variant="outline"><Link href="/admin/staff">{t("nav.items.staff")}</Link></Button>
              </div>
            </div>
          ) : (
            <SchemaForm
              key={formKey}
              testId="register-staff-form"
              columns={2}
              schema={S.registerStaffSchema}
              submitLabel={t("staff.register")}
              initial={{ designation: "technician" }}
              onSubmit={async (input) => {
                const res = await run(input);
                if (res.ok) setCreated(res.data.email);
                return res.ok ? undefined : res.error.fieldErrors;
              }}
              fields={[
                { name: "displayName", label: t("common.name"), type: "text", required: true },
                { name: "email", label: t("common.email"), type: "email", required: true },
                { name: "phone", label: t("fields.mobile"), type: "phone" },
                { name: "designation", label: t("staff.designation"), type: "select", required: true, options: STAFF_DESIGNATIONS.map((d) => ({ value: d, label: t(`designations.${d}`) })) },
                { name: "password", label: t("auth.password"), type: "password", required: true, description: t("auth.passwordRules") },
                { name: "confirmPassword", label: t("auth.confirmPassword"), type: "password", required: true },
              ]}
            />
          )}
        </CardContent>
      </Card>
    </PortalPage>
  );
}
