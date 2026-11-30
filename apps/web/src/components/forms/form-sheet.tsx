"use client";

import { InfoIcon } from "lucide-react";
import type { FormEventHandler, ReactNode } from "react";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/provider";

export interface FormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
  submitLabel: string;
  submitting: boolean;
  /** Explains what happens on submit (e.g. requires Phase 2 authentication). */
  notice?: ReactNode;
  children: ReactNode;
  testId?: string;
}

/** Side panel hosting a validated create/edit form. */
export function FormSheet({
  open,
  onOpenChange,
  title,
  description,
  onSubmit,
  submitLabel,
  submitting,
  notice,
  children,
  testId,
}: FormSheetProps) {
  const t = useTranslation();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        closeLabel={t("common.close")}
        className="sm:max-w-lg"
        data-testid={testId}
      >
        <form onSubmit={onSubmit} noValidate className="flex h-full flex-col">
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-4">
            {notice ? (
              <div className="flex gap-2 rounded-lg border border-primary/20 bg-primary-soft/60 p-3 text-[13px] text-primary-soft-foreground">
                <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div>{notice}</div>
              </div>
            ) : null}
            {children}
          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={submitting} data-testid="form-submit">
              {submitting ? t("common.saving") : submitLabel}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
