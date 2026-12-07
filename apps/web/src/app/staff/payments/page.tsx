"use client";

import { Suspense } from "react";
import { PortalPage } from "@/components/app/page";
import { PaymentDesk } from "@/features/payments/payment-desk";
import { useI18n } from "@/lib/i18n/provider";

export default function Page() {
  const { t } = useI18n();
  return (
    <PortalPage title={t("nav.items.payments")} description={t("paymentDesk.description")}>
      <Suspense>
        <PaymentDesk />
      </Suspense>
    </PortalPage>
  );
}
