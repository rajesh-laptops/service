"use client";

import { createContext, useContext, useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

interface FieldIds {
  id: string;
  descriptionId: string;
  errorId: string;
  invalid: boolean;
  describedBy: string | undefined;
}

const FieldContext = createContext<FieldIds | null>(null);

/** Accessible ids for the control rendered inside a FormField. */
export function useFieldIds(): FieldIds {
  const ctx = useContext(FieldContext);
  if (!ctx) throw new Error("useFieldIds must be used inside <FormField>.");
  return ctx;
}

export interface FormFieldProps {
  label: string;
  /** Validation message or translation key (Zod schemas emit keys such as "validation.required"). */
  error?: string;
  description?: ReactNode;
  required?: boolean;
  className?: string;
  id?: string;
  children: ReactNode;
  labelAction?: ReactNode;
}

export function FormField({
  label,
  error,
  description,
  required,
  className,
  id,
  children,
  labelAction,
}: FormFieldProps) {
  const { tm, t } = useI18n();
  const autoId = useId();
  const fieldId = id ?? autoId;
  const descriptionId = `${fieldId}-description`;
  const errorId = `${fieldId}-error`;
  const message = tm(error);
  const describedBy =
    [description ? descriptionId : null, message ? errorId : null].filter(Boolean).join(" ") ||
    undefined;

  return (
    <FieldContext.Provider
      value={{ id: fieldId, descriptionId, errorId, invalid: !!message, describedBy }}
    >
      <div
        className={cn("grid content-start gap-1.5", className)}
        data-invalid={!!message || undefined}
      >
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={fieldId}>
            {label}
            {required ? (
              <span className="ml-0.5 text-destructive" aria-hidden="true">
                *
              </span>
            ) : (
              <span className="ml-1.5 text-xs leading-none font-normal text-muted-foreground">
                ({t("common.optional")})
              </span>
            )}
          </Label>
          {labelAction}
        </div>
        {children}
        {description && !message ? (
          <p id={descriptionId} className="text-xs text-muted-foreground">
            {description}
          </p>
        ) : null}
        {message ? <FormError id={errorId} message={message} /> : null}
      </div>
    </FieldContext.Provider>
  );
}

export function FormError({
  message,
  id,
  className,
}: {
  message: string;
  id?: string;
  className?: string;
}) {
  return (
    <p
      id={id}
      role="alert"
      className={cn("animate-tab-enter text-xs font-medium text-destructive", className)}
    >
      {message}
    </p>
  );
}
