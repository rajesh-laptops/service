"use client";

import { CalendarIcon } from "lucide-react";
import { useController, type Control, type FieldValues, type Path } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { FormField, useFieldIds, type FormFieldProps } from "./form-field";

/**
 * Date input built on the native date control: accessible, keyboard friendly and uses the
 * platform picker on Android/iOS. Values are YYYY-MM-DD strings (business-local dates).
 */
export function DateInput({
  value,
  onChange,
  className,
  label,
  min,
  max,
  testId,
  ...rest
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  label?: string;
  min?: string;
  max?: string;
  testId?: string;
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const t = useTranslation();
  return (
    <div className={cn("relative", className)}>
      <CalendarIcon
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label ?? t("common.selectDate")}
        data-testid={testId}
        className="pl-9 [&::-webkit-calendar-picker-indicator]:opacity-60"
        {...rest}
      />
    </div>
  );
}

function ControlledDate<T extends FieldValues>({
  control,
  name,
}: {
  control: Control<T>;
  name: Path<T>;
}) {
  const { field } = useController({ control, name });
  const { id, invalid, describedBy } = useFieldIds();
  return (
    <DateInput
      id={id}
      value={(field.value as string | undefined) ?? ""}
      onChange={field.onChange}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
    />
  );
}

export function DatePicker<T extends FieldValues>({
  control,
  name,
  ...fieldProps
}: { control: Control<T>; name: Path<T> } & Omit<FormFieldProps, "children" | "error">) {
  const { fieldState } = useController({ control, name });
  return (
    <FormField {...fieldProps} error={fieldState.error?.message}>
      <ControlledDate control={control} name={name} />
    </FormField>
  );
}

/** From/To date range filter used in table toolbars. */
export function DateRangeFilter({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
}) {
  const t = useTranslation();
  return (
    <div className="flex items-center gap-2">
      <DateInput
        value={from}
        max={to || undefined}
        onChange={(v) => onChange({ from: v, to })}
        label={t("common.from")}
        className="w-[150px]"
        testId="date-from"
      />
      <span className="text-xs text-muted-foreground">–</span>
      <DateInput
        value={to}
        min={from || undefined}
        onChange={(v) => onChange({ from, to: v })}
        label={t("common.to")}
        className="w-[150px]"
        testId="date-to"
      />
    </div>
  );
}
