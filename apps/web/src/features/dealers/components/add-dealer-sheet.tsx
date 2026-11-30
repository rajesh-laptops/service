"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { dealerSchema, type DealerInput } from "@lsc/validation";
import { FormSheet } from "@/components/forms/form-sheet";
import { PhoneInput } from "@/components/forms/phone-input";
import { TextInput } from "@/components/forms/text-input";
import { useApiSubmit } from "@/hooks/use-api-submit";
import { useTranslation } from "@/lib/i18n/provider";
import { createDealer } from "../api/dealer-mutations";

const DEFAULTS: DealerInput = {
  businessName: "",
  ownerName: "",
  phone: "",
  email: "",
  address: "",
  city: "",
};

export function AddDealerSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslation();
  const form = useForm<DealerInput>({
    resolver: zodResolver(dealerSchema),
    defaultValues: DEFAULTS,
    mode: "onTouched",
  });
  const { submit, submitting } = useApiSubmit(createDealer, {
    successMessage: t("forms.saved"),
    onSuccess: () => onOpenChange(false),
  });
  return (
    <FormSheet
      open={open}
      onOpenChange={(o) => {
        if (!o) form.reset(DEFAULTS);
        onOpenChange(o);
      }}
      title={t("dealers.addTitle")}
      description={t("dealers.addDescription")}
      notice={t("settings.validationOnlyNote")}
      submitLabel={t("dealers.addDealer")}
      submitting={submitting}
      testId="add-dealer-sheet"
      onSubmit={form.handleSubmit((values) => submit(values))}
    >
      <TextInput
        control={form.control}
        name="businessName"
        label={t("dealers.fields.businessName")}
        required
      />
      <TextInput
        control={form.control}
        name="ownerName"
        label={t("dealers.fields.ownerName")}
        required
      />
      <PhoneInput control={form.control} name="phone" label={t("dealers.fields.phone")} required />
      <TextInput
        control={form.control}
        name="email"
        label={t("dealers.fields.email")}
        type="email"
      />
      <TextInput
        control={form.control}
        name="address"
        label={t("dealers.fields.address")}
        required
        multiline
      />
      <TextInput control={form.control} name="city" label={t("dealers.fields.city")} required />
    </FormSheet>
  );
}
