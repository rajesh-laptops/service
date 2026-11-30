"use client";

import { InfoIcon } from "lucide-react";
import type { ServiceJob } from "@lsc/shared-types";
import { DetailDrawer, DetailList, DetailSection } from "@/components/dialogs/detail-drawer";
import { ServiceStatusBadge } from "@/components/feedback/status-badge";
import { useI18n } from "@/lib/i18n/provider";
import { formatCurrency, formatDateTime, formatPhone } from "@/lib/utils/format";

export function ServiceDetailsDrawer({
  job,
  onClose,
}: {
  job: ServiceJob | null;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  return (
    <DetailDrawer
      open={!!job}
      onOpenChange={(o) => !o && onClose()}
      title={job ? t("services.detailsTitle", { id: job.displayId }) : ""}
      description={job?.customerName}
      testId="service-details"
    >
      {job ? (
        <>
          <div className="flex items-center gap-2">
            <ServiceStatusBadge status={job.status} />
          </div>
          <DetailSection title={t("services.columns.customer")}>
            <DetailList
              items={[
                { label: t("common.name"), value: job.customerName },
                { label: t("common.phone"), value: formatPhone(job.customerPhone) },
              ]}
            />
          </DetailSection>
          <DetailSection title={t("services.laptop")}>
            <DetailList
              items={[
                { label: t("services.columns.brand"), value: job.laptop.brand },
                { label: t("services.columns.model"), value: job.laptop.model },
                { label: t("services.columns.problem"), value: job.problem },
                {
                  label: t("services.columns.technician"),
                  value: job.assignedTechnicianName ?? t("services.unassigned"),
                },
                {
                  label: t("services.columns.registeredAt"),
                  value: formatDateTime(job.registeredAt, locale),
                },
                ...(job.estimatedCostPaise !== undefined
                  ? [
                      {
                        label: t("services.estimate"),
                        value: formatCurrency(job.estimatedCostPaise, locale),
                      },
                    ]
                  : []),
              ]}
            />
          </DetailSection>
          <DetailSection title={t("services.timeline")}>
            <p className="flex gap-2 rounded-lg border border-dashed border-border bg-muted/40 p-3 text-[13px] text-muted-foreground">
              <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t("services.timelinePending")}
            </p>
          </DetailSection>
        </>
      ) : null}
    </DetailDrawer>
  );
}
