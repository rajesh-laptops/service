"use client";

import type { Booking } from "@lsc/shared-types";
import { DetailDrawer, DetailList, DetailSection } from "@/components/dialogs/detail-drawer";
import { BookingStatusBadge } from "@/components/feedback/status-badge";
import { useI18n } from "@/lib/i18n/provider";
import { formatDateTime, formatPhone } from "@/lib/utils/format";

export function BookingDetailsDrawer({
  booking,
  onClose,
}: {
  booking: Booking | null;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  return (
    <DetailDrawer
      open={!!booking}
      onOpenChange={(o) => !o && onClose()}
      title={booking ? t("bookings.detailsTitle", { id: booking.displayId }) : ""}
      description={booking?.customerName}
      testId="booking-details"
    >
      {booking ? (
        <>
          <BookingStatusBadge status={booking.status} />
          <DetailSection title={t("bookings.customerDetails")}>
            <DetailList
              items={[
                { label: t("common.name"), value: booking.customerName },
                { label: t("common.phone"), value: formatPhone(booking.customerPhone) },
              ]}
            />
          </DetailSection>
          <DetailSection title={t("bookings.appointmentDetails")}>
            <DetailList
              items={[
                {
                  label: t("bookings.columns.appointment"),
                  value: formatDateTime(booking.appointmentAt, locale),
                },
                {
                  label: t("bookings.columns.laptop"),
                  value: [booking.laptopBrand, booking.laptopModel].filter(Boolean).join(" "),
                },
                { label: t("bookings.columns.issue"), value: booking.issueSummary },
                {
                  label: t("bookings.columns.channel"),
                  value: t(`bookings.channels.${booking.channel}`),
                },
              ]}
            />
          </DetailSection>
          {booking.notes ? (
            <DetailSection title={t("bookings.notes")}>
              <p className="rounded-lg bg-muted/60 p-3 text-[13px]">{booking.notes}</p>
            </DetailSection>
          ) : null}
        </>
      ) : null}
    </DetailDrawer>
  );
}
