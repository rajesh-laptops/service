"use client";

import { useState, type ReactNode } from "react";
import type { z } from "zod";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useCommand } from "@/hooks/use-command";
import { newRequestId } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n/provider";
import { SchemaForm, type FieldDef } from "./schema-form";

export interface ActionDialogProps<R> {
  command: string;
  title: string;
  description?: ReactNode;
  triggerLabel: ReactNode;
  triggerVariant?: ButtonProps["variant"];
  triggerSize?: ButtonProps["size"];
  triggerClassName?: string;
  triggerTestId?: string;
  fields: FieldDef[];
  schema: z.ZodType;
  initial?: Record<string, unknown>;
  /** Hidden input values (ids). A fresh clientRequestId is added when `idempotent`. */
  extra?: Record<string, unknown>;
  idempotent?: boolean;
  submitLabel?: string;
  success: string | ((data: R) => string);
  onDone?: (data: R) => void;
  disabled?: boolean;
  wide?: boolean;
  transform?: (input: Record<string, unknown>) => Record<string, unknown>;
}

/** Button + dialog + validated form bound to one backend command. Closes only on real success. */
export function ActionDialog<R = unknown>(p: ActionDialogProps<R>) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const [requestId, setRequestId] = useState(newRequestId);
  const { run } = useCommand<R>(p.command, { success: p.success });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setRequestId(newRequestId());
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant={p.triggerVariant ?? "default"}
          size={p.triggerSize ?? "sm"}
          className={p.triggerClassName}
          disabled={p.disabled}
          data-testid={p.triggerTestId}
        >
          {p.triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className={p.wide ? "max-w-2xl" : undefined} closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{p.title}</DialogTitle>
          {p.description ? <DialogDescription>{p.description}</DialogDescription> : <DialogDescription className="sr-only">{p.title}</DialogDescription>}
        </DialogHeader>
        <SchemaForm
          fields={p.fields}
          schema={p.schema}
          initial={p.initial}
          extra={{ ...p.extra, ...(p.idempotent ? { clientRequestId: requestId } : {}) }}
          submitLabel={p.submitLabel ?? t("common.save")}
          columns={p.wide ? 2 : 1}
          transform={p.transform}
          testId={p.triggerTestId ? `${p.triggerTestId}-form` : undefined}
          onSubmit={async (input) => {
            const res = await run(input);
            if (res.ok) {
              setOpen(false);
              p.onDone?.(res.data);
              return undefined;
            }
            return res.error.fieldErrors;
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/** One-click command button with optional in-app confirmation dialog (e.g. confirm booking). */
export function CommandButton<R = unknown>({
  command,
  input,
  label,
  success,
  variant = "outline",
  size = "sm",
  className,
  confirm,
  onDone,
  testId,
  disabled,
}: {
  command: string;
  input: unknown;
  label: ReactNode;
  success: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
  confirm?: string;
  onDone?: (d: R) => void;
  testId?: string;
  disabled?: boolean;
}) {
  const t = useTranslation();
  const { run, pending } = useCommand<R>(command, { success });
  const [confirmOpen, setConfirmOpen] = useState(false);

  const execute = async () => {
    const res = await run(input);
    if (res.ok) {
      setConfirmOpen(false);
      onDone?.(res.data);
    }
  };

  if (!confirm) {
    return (
      <Button
        size={size}
        variant={variant}
        className={className}
        disabled={pending || disabled}
        data-testid={testId}
        onClick={() => void execute()}
      >
        {label}
      </Button>
    );
  }

  return (
    <Dialog open={confirmOpen} onOpenChange={(o) => !pending && setConfirmOpen(o)}>
      <DialogTrigger asChild>
        <Button size={size} variant={variant} className={className} disabled={pending || disabled} data-testid={testId}>
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{confirm}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmOpen(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="button" variant={variant === "destructive" ? "destructive" : "accent"} disabled={pending} data-testid={testId ? `${testId}-confirm` : "command-confirm"} onClick={() => void execute()}>
            {t("common.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
