"use client";

import type { TimestampLike } from "@lsc/shared-types";
import { z } from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { MailQuestionIcon, MessageCircleIcon, PhoneIcon } from "lucide-react";
import { useState } from "react";
import { ActionDialog } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { PortalPage } from "@/components/app/page";
import { DetailDrawer, DetailList } from "@/components/dialogs/detail-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import { whatsappUrl } from "@/config/business";
import { formatDateTime, formatPhone } from "@/lib/utils/format";
import { useReady } from "./operations";

interface ContactRequestDoc {
  id: string;
  name: string;
  phone: string;
  message: string;
  status: "new" | "contacted" | "converted" | "closed";
  note?: string;
  handledBy?: { name: string; role: string } | null;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

const ENQUIRY_STATUSES = ["new", "contacted", "converted", "closed"] as const;
const STATUS_TONE: Record<ContactRequestDoc["status"], "info" | "warning" | "success" | "neutral"> = {
  new: "info",
  contacted: "warning",
  converted: "success",
  closed: "neutral",
};

const updateEnquirySchema = z.object({
  enquiryId: z.string().min(1),
  status: z.enum(ENQUIRY_STATUSES),
  note: z.string().trim().max(500).optional(),
});

export function AdminEnquiries() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const canView = has("customers.view");
  const state = useLiveCollection<ContactRequestDoc>(ready && canView ? "contactRequests" : null, [orderBy("createdAt", "desc")], [ready, canView]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = (state.data ?? []).find((e) => e.id === selectedId) ?? null;

  return (
    <PortalPage title="Customer Enquiries" description="Website contact messages and repair enquiries submitted by customers.">
      <LiveTable
        testId="enquiries-table"
        state={state}
        csvName="enquiries"
        searchText={(e) => `${e.name} ${e.phone} ${e.message} ${e.note ?? ""}`}
        statusFilter={{
          label: t("common.status"),
          options: ENQUIRY_STATUSES.map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) })),
          get: (e) => e.status,
        }}
        onRowClick={(e) => setSelectedId(e.id)}
        empty={{ icon: MailQuestionIcon, title: "No customer enquiries yet." }}
        columns={[
          { id: "name", header: t("common.name"), cell: (e) => <span className="font-medium">{e.name}</span>, value: (e) => e.name, sortable: true },
          { id: "phone", header: t("common.phone"), cell: (e) => formatPhone(e.phone), value: (e) => e.phone },
          { id: "message", header: "Message", cell: (e) => <span className="block max-w-md truncate">{e.message}</span>, value: (e) => e.message },
          { id: "status", header: t("common.status"), cell: (e) => <Badge tone={STATUS_TONE[e.status] ?? "neutral"}>{e.status}</Badge>, value: (e) => e.status, sortable: true },
          { id: "created", header: t("fields.date"), cell: (e) => (e.createdAt ? formatDateTime(e.createdAt.toDate(), locale) : ""), value: (e) => e.createdAt?.toMillis?.() ?? 0, sortable: true },
        ]}
      />
      {selected ? (
        <DetailDrawer open onOpenChange={(o) => !o && setSelectedId(null)} title={selected.name} description={formatPhone(selected.phone)}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={STATUS_TONE[selected.status] ?? "neutral"}>{selected.status}</Badge>
            <Button asChild size="sm" variant="outline">
              <a href={`tel:${selected.phone}`}><PhoneIcon /> Call</a>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={whatsappUrl(selected.phone, `Hello ${selected.name}, this is Rajesh Laptop Repairs Karimnagar following up on your enquiry.`)} target="_blank" rel="noreferrer"><MessageCircleIcon /> WhatsApp</a>
            </Button>
            {has("customers.manage") ? (
              <ActionDialog
                command="updateEnquiry"
                title="Update Enquiry"
                triggerLabel="Update Status"
                schema={updateEnquirySchema}
                extra={{ enquiryId: selected.id }}
                initial={{ status: selected.status, note: selected.note ?? "" }}
                success={t("common.saved")}
                fields={[
                  { name: "status", label: t("common.status"), type: "select", required: true, options: ENQUIRY_STATUSES.map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) })) },
                  { name: "note", label: t("common.notes"), type: "textarea" },
                ]}
              />
            ) : null}
          </div>
          <DetailList
            items={[
              { label: t("common.phone"), value: formatPhone(selected.phone) },
              { label: "Message", value: selected.message },
              { label: t("common.notes"), value: selected.note ?? "—" },
              { label: t("fields.by"), value: selected.handledBy?.name ?? "—" },
              { label: t("fields.date"), value: selected.createdAt ? formatDateTime(selected.createdAt.toDate(), locale) : "—" },
            ]}
          />
        </DetailDrawer>
      ) : null}
    </PortalPage>
  );
}
