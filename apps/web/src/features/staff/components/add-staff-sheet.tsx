"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ACCOUNT_STATUSES, STAFF_ROLES } from "@lsc/constants";
import { staffSchema, type StaffInput } from "@lsc/validation";
import { DatePicker } from "@/components/forms/date-picker";
import { FormSheet } from "@/components/forms/form-sheet";
import { PhoneInput } from "@/components/forms/phone-input";
import { SelectInput } from "@/components/forms/select-input";
import { TextInput } from "@/components/forms/text-input";
import { useApiSubmit } from "@/hooks/use-api-submit";
import { useTranslation } from "@/lib/i18n/provider";
import { toBusinessDateKey } from "@/lib/utils/format";
import { createStaffMember } from "../api/staff-mutations";

export function AddStaffSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslation();
  const defaults: StaffInput = {
    name: "",
    phone: "",
    email: "",
    staffRole: "technician",
    status: "active",
    joinedAt: toBusinessDateKey(new Date()),
  };
  const form = useForm<StaffInput>({
    resolver: zodResolver(staffSchema),
    defaultValues: defaults,
    mode: "onTouched",
  });
  const { submit, submitting } = useApiSubmit(createStaffMember, {
    successMessage: t("forms.saved"),
    onSuccess: () => onOpenChange(false),
  });

  return (
    <FormSheet
      open={open}
      onOpenChange={(o) => {
        if (!o) form.reset(defaults);
        onOpenChange(o);
      }}
      title={t("staff.addTitle")}
      description={t("staff.addDescription")}
      notice={t("staff.loginAccessNote")}
      submitLabel={t("staff.submit")}
      submitting={submitting}
      testId="add-staff-sheet"
      onSubmit={form.handleSubmit((values) => submit(values))}
    >
      <TextInput
        control={form.control}
        name="name"
        label={t("staff.fields.name")}
        required
        autoComplete="name"
      />
      <PhoneInput control={form.control} name="phone" label={t("staff.fields.phone")} required />
      <TextInput control={form.control} name="email" label={t("staff.fields.email")} type="email" />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectInput
          control={form.control}
          name="staffRole"
          label={t("staff.fields.staffRole")}
          required
          options={STAFF_ROLES.map((r) => ({ value: r, label: t(`staffRoles.${r}`) }))}
        />
        <SelectInput
          control={form.control}
          name="status"
          label={t("staff.fields.status")}
          required
          options={ACCOUNT_STATUSES.map((s) => ({ value: s, label: t(`status.account.${s}`) }))}
        />
      </div>
      <DatePicker
        control={form.control}
        name="joinedAt"
        label={t("staff.fields.joinedAt")}
        required
      />
    </FormSheet>
  );
}
