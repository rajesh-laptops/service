"use client";

import type { ComponentProps } from "react";
import { useController, type Control, type FieldValues, type Path } from "react-hook-form";
import { Input, Textarea } from "@/components/ui/input";
import { FormField, useFieldIds, type FormFieldProps } from "./form-field";

type BaseProps<T extends FieldValues> = {
  control: Control<T>;
  name: Path<T>;
} & Omit<FormFieldProps, "children" | "error">;

function ControlledInput<T extends FieldValues>({
  control,
  name,
  multiline,
  ...props
}: { control: Control<T>; name: Path<T>; multiline?: boolean } & Omit<
  ComponentProps<"input">,
  "name"
>) {
  const { field } = useController({ control, name });
  const { id, invalid, describedBy } = useFieldIds();
  const shared = {
    id,
    name: field.name,
    value: (field.value as string | undefined) ?? "",
    onChange: field.onChange,
    onBlur: field.onBlur,
    ref: field.ref,
    "aria-invalid": invalid || undefined,
    "aria-describedby": describedBy,
  };
  if (multiline)
    return (
      <Textarea {...shared} placeholder={props.placeholder} disabled={props.disabled} rows={3} />
    );
  return <Input {...props} {...shared} />;
}

export function TextInput<T extends FieldValues>({
  control,
  name,
  label,
  description,
  required,
  className,
  labelAction,
  multiline,
  ...inputProps
}: BaseProps<T> & { multiline?: boolean } & Omit<ComponentProps<"input">, "name">) {
  const { fieldState } = useController({ control, name });
  return (
    <FormField
      label={label}
      description={description}
      required={required}
      className={className}
      error={fieldState.error?.message}
      labelAction={labelAction}
    >
      <ControlledInput control={control} name={name} multiline={multiline} {...inputProps} />
    </FormField>
  );
}
