"use client";

import { useController, type Control, type FieldValues, type Path } from "react-hook-form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTranslation } from "@/lib/i18n/provider";
import { FormField, useFieldIds, type FormFieldProps } from "./form-field";

export interface SelectOption {
  value: string;
  label: string;
}

function ControlledSelect<T extends FieldValues>({
  control,
  name,
  options,
  placeholder,
  disabled,
}: {
  control: Control<T>;
  name: Path<T>;
  options: readonly SelectOption[];
  placeholder?: string;
  disabled?: boolean;
}) {
  const t = useTranslation();
  const {
    field: { ref, name: fieldName, value, onChange, onBlur },
  } = useController({ control, name });
  const { id, invalid, describedBy } = useFieldIds();
  return (
    <Select
      value={(value as string | undefined) ?? ""}
      onValueChange={onChange}
      disabled={disabled}
      name={fieldName}
    >
      <SelectTrigger
        id={id}
        ref={ref}
        onBlur={onBlur}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
      >
        <SelectValue placeholder={placeholder ?? t("common.selectOption")} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function SelectInput<T extends FieldValues>({
  control,
  name,
  options,
  placeholder,
  disabled,
  ...fieldProps
}: {
  control: Control<T>;
  name: Path<T>;
  options: readonly SelectOption[];
  placeholder?: string;
  disabled?: boolean;
} & Omit<FormFieldProps, "children" | "error">) {
  const { fieldState } = useController({ control, name });
  return (
    <FormField {...fieldProps} error={fieldState.error?.message}>
      <ControlledSelect
        control={control}
        name={name}
        options={options}
        placeholder={placeholder}
        disabled={disabled}
      />
    </FormField>
  );
}
