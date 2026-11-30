"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { SUPPORTED_LOCALES } from "@lsc/constants";
import { customerSchema, type CustomerInput } from "@lsc/validation";
import { FormSheet } from "@/components/forms/form-sheet";
import { PhoneInput } from "@/components/forms/phone-input";
import { SelectInput } from "@/components/forms/select-input";
import { TextInput } from "@/components/forms/text-input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useApiSubmit } from "@/hooks/use-api-submit";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useTranslation } from "@/lib/i18n/provider";
import { createCustomer } from "../api/customer-mutations";

const DEFAULTS: CustomerInput = {
  name: "",
  phone: "",
  email: "",
  address: "",
  preferredLocale: "te",
  whatsappOptIn: true,
};

export function AddCustomerSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslation();
  const form = useForm<CustomerInput>({
    resolver: zodResolver(customerSchema),
    defaultValues: DEFAULTS,
    mode: "onTouched",
  });
  const { submit, submitting } = useApiSubmit(createCustomer, {
    successMessage: t("forms.saved"),
    onSuccess: () => onOpenChange(false),
  });
  const optIn = useWatch({ control: form.control, name: "whatsappOptIn" });

  return (
    <FormSheet
      open={open}
      onOpenChange={(o) => {
        if (!o) form.reset(DEFAULTS);
        onOpenChange(o);
      }}
      title={t("customers.addTitle")}
      description={t("customers.addDescription")}
      notice={t("settings.validationOnlyNote")}
      submitLabel={t("customers.addCustomer")}
      submitting={submitting}
      testId="add-customer-sheet"
      onSubmit={form.handleSubmit((values) => submit(values))}
    >
      <TextInput
        control={form.control}
        name="name"
        label={t("common.name")}
        required
        autoComplete="name"
      />
      <PhoneInput
        control={form.control}
        name="phone"
        label={t("customers.columns.phone")}
        required
      />
      <TextInput
        control={form.control}
        name="email"
        label={t("common.email")}
        type="email"
        autoComplete="email"
      />
      <TextInput control={form.control} name="address" label={t("common.address")} multiline />
      <SelectInput
        control={form.control}
        name="preferredLocale"
        label={t("customers.preferredLanguage")}
        required
        options={SUPPORTED_LOCALES.map((l) => ({ value: l, label: LOCALE_NATIVE_NAMES[l] }))}
      />
      <div className="flex items-center justify-between rounded-lg border border-border p-3">
        <Label htmlFor="whatsappOptIn">{t("customers.whatsappOptIn")}</Label>
        <Switch
          id="whatsappOptIn"
          checked={optIn}
          onCheckedChange={(v) => form.setValue("whatsappOptIn", v, { shouldDirty: true })}
        />
      </div>
    </FormSheet>
  );
}
