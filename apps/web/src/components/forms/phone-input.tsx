"use client";

import { useController, type Control, type FieldValues, type Path } from "react-hook-form";
import { DEFAULT_COUNTRY_CODE } from "@lsc/constants";
import { inputClassName } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FormField, useFieldIds, type FormFieldProps } from "./form-field";

/** Strip a leading +91 so the field always shows the 10 local digits. */
export function toLocalDigits(value: string | undefined): string {
  if (!value) return "";
  return value.replace(/^\+91/, "").replace(/[^\d]/g, "").slice(0, 10);
}

function ControlledPhone<T extends FieldValues>({
  control,
  name,
  disabled,
}: {
  control: Control<T>;
  name: Path<T>;
  disabled?: boolean;
}) {
  const {
    field: { ref, name: fieldName, value, onChange, onBlur },
  } = useController({ control, name });
  const { id, invalid, describedBy } = useFieldIds();
  return (
    <div
      className={cn(
        inputClassName,
        "items-center gap-2 p-0 pl-3 read-only:bg-card focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20",
        invalid && "border-destructive",
      )}
    >
      <span className="text-sm text-muted-foreground select-none" aria-hidden="true">
        {DEFAULT_COUNTRY_CODE}
      </span>
      <span className="h-5 w-px bg-border" aria-hidden="true" />
      <input
        id={id}
        ref={ref}
        name={fieldName}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        maxLength={10}
        placeholder="98765 43210"
        disabled={disabled}
        value={toLocalDigits(value as string | undefined)}
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, 10))}
        onBlur={onBlur}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="h-full min-w-0 flex-1 bg-transparent pr-3 text-sm outline-none placeholder:text-muted-foreground/80"
      />
    </div>
  );
}

/** Indian mobile number input (+91 prefix, 10 digits). Validated by `indianMobileSchema`. */
export function PhoneInput<T extends FieldValues>({
  control,
  name,
  disabled,
  ...fieldProps
}: { control: Control<T>; name: Path<T>; disabled?: boolean } & Omit<
  FormFieldProps,
  "children" | "error"
>) {
  const { fieldState } = useController({ control, name });
  return (
    <FormField {...fieldProps} error={fieldState.error?.message}>
      <ControlledPhone control={control} name={name} disabled={disabled} />
    </FormField>
  );
}
