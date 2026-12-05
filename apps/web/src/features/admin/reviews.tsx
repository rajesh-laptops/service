"use client";

import { CUSTOMER_REVIEW_STATUSES } from "@lsc/constants";
import type { CustomerReviewDoc, GoogleReviewDoc } from "@lsc/shared-types";
import { orderBy } from "firebase/firestore";
import { CloudDownloadIcon, FileTextIcon, RefreshCwIcon, StarIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { CommandButton } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { PortalPage } from "@/components/app/page";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useReady } from "@/features/admin/operations";
import { Stars } from "@/features/public/reviews";
import { useAuth } from "@/features/auth/auth-provider";
import { runCommand } from "@/lib/api/client";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDateTime } from "@/lib/utils/format";

interface SyncStatus {
  configured: boolean;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  imported: number;
  historicalCount: number;
}

export function AdminReviews() {
  const { t, locale } = useI18n();
  const { ready, has } = useReady();
  const { getToken } = useAuth();
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [tick, setTick] = useState(0);
  const state = useLiveCollection<GoogleReviewDoc>(ready && has("settings.manage") ? "googleReviews" : null, [orderBy("updatedAt", "desc")], [ready], 1000);

  useEffect(() => {
    let live = true;
    void (async () => {
      const res = await runCommand<SyncStatus>("getReviewSyncStatus", {}, await getToken());
      if (live && res.ok) setStatus(res.data);
    })();
    return () => {
      live = false;
    };
  }, [getToken, tick]);
  const refresh = () => setTick((x) => x + 1);

  return (
    <PortalPage title={t("nav.items.reviews")} description={t("adminReviews.description")}>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><CloudDownloadIcon className="size-5" /> {t("adminReviews.gbpTitle")}</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm" data-testid="review-sync-status">
            <p>{t("adminReviews.connection")}: <Badge tone={status?.configured ? "success" : "warning"}>{status?.configured ? t("adminReviews.configured") : t("adminReviews.notConfigured")}</Badge></p>
            <p className="text-muted-foreground">{t("adminReviews.lastSuccess")}: {status?.lastSuccessAt ? formatDateTime(status.lastSuccessAt, locale) : "—"}</p>
            <p className="text-muted-foreground">{t("adminReviews.lastAttempt")}: {status?.lastAttemptAt ? formatDateTime(status.lastAttemptAt, locale) : "—"}</p>
            {status?.lastError ? <p className="rounded-md bg-destructive-soft px-3 py-2 text-destructive-soft-foreground">{status.lastError}</p> : null}
            {!status?.configured ? <p className="text-xs text-muted-foreground">{t("adminReviews.gbpHint")}</p> : null}
            <CommandButton command="syncGoogleReviews" input={{}} label={<><RefreshCwIcon /> {t("adminReviews.syncNow")}</>} success={t("adminReviews.synced")} disabled={!status?.configured} onDone={refresh} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><FileTextIcon className="size-5" /> {t("adminReviews.historicalTitle")}</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-muted-foreground">{t("adminReviews.historicalBody", { count: status?.historicalCount ?? 0 })}</p>
            <CommandButton command="importHistoricalReviews" input={{}} label={t("adminReviews.import")} success={t("adminReviews.imported")} disabled={!status?.historicalCount} onDone={refresh} />
          </CardContent>
        </Card>
      </div>
      <LiveTable
        testId="reviews-table"
        state={state}
        csvName="reviews"
        searchText={(r) => `${r.reviewerName} ${r.text ?? ""}`}
        empty={{ icon: StarIcon, title: t("reviews.none") }}
        columns={[
          { id: "name", header: t("adminReviews.reviewer"), cell: (r) => <span className="font-medium">{r.reviewerName}</span>, value: (r) => r.reviewerName, sortable: true },
          { id: "rating", header: t("adminReviews.rating"), cell: (r) => <Stars rating={r.rating} />, value: (r) => r.rating ?? 0, sortable: true },
          { id: "text", header: t("adminReviews.text"), cell: (r) => <span className="line-clamp-2 max-w-md text-sm">{r.text ?? "—"}</span> },
          { id: "reply", header: t("reviews.ownerResponse"), cell: (r) => (r.ownerReply ? t("common.yes") : t("common.no")), value: (r) => (r.ownerReply ? 1 : 0) },
          { id: "source", header: t("fields.source"), cell: (r) => t(r.source === "google_business_profile" ? "adminReviews.sourceGbp" : "adminReviews.sourceHistorical"), value: (r) => r.source },
          { id: "visible", header: t("adminReviews.visibility"), cell: (r) => (
            <CommandButton command="setReviewHidden" input={{ reviewId: r.id, hidden: !r.hidden }} label={r.hidden ? t("adminReviews.show") : t("adminReviews.hide")} success={t("common.saved")} variant={r.hidden ? "default" : "outline"} />
          ), value: (r) => (r.hidden ? 0 : 1) },
        ]}
      />
      <WebsiteFeedback />
    </PortalPage>
  );
}

/** Moderation queue for feedback submitted on the website (shown separately from Google reviews). */
function WebsiteFeedback() {
  const { t, locale } = useI18n();
  const state = useLiveCollection<CustomerReviewDoc>("customerReviews", [orderBy("createdAt", "desc")], [], 300);
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold">{t("customerReviews.adminTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("customerReviews.adminHint")}</p>
      </div>
      <LiveTable
        testId="website-feedback-table"
        state={state}
        csvName="website-feedback"
        searchText={(r) => `${r.name} ${r.message}`}
        statusFilter={{ label: t("common.status"), options: CUSTOMER_REVIEW_STATUSES.map((s) => ({ value: s, label: t(`customerReviews.status.${s}` as TranslationKey) })), get: (r) => r.status }}
        empty={{ icon: StarIcon, title: t("customerReviews.none") }}
        columns={[
          { id: "name", header: t("adminReviews.reviewer"), cell: (r) => <span className="font-medium">{r.name}</span>, value: (r) => r.name, sortable: true },
          { id: "rating", header: t("adminReviews.rating"), cell: (r) => <Stars rating={r.rating} />, value: (r) => r.rating, sortable: true },
          { id: "text", header: t("adminReviews.text"), cell: (r) => <span className="line-clamp-3 max-w-md text-sm">{r.message}</span> },
          { id: "date", header: t("fields.date"), cell: (r) => (r.createdAt ? formatDateTime(r.createdAt.toDate(), locale) : "…"), value: (r) => r.createdAt?.toMillis?.() ?? 0, sortable: true },
          { id: "status", header: t("common.status"), cell: (r) => <Badge tone={r.status === "APPROVED" ? "success" : r.status === "REJECTED" ? "danger" : "warning"}>{t(`customerReviews.status.${r.status}` as TranslationKey)}</Badge>, value: (r) => r.status },
          {
            id: "actions",
            header: "",
            cell: (r) => (
              <div className="flex gap-1.5">
                {r.status !== "APPROVED" ? <CommandButton command="moderateCustomerReview" input={{ reviewId: r.id, status: "APPROVED" }} label={t("customerReviews.approve")} success={t("common.saved")} variant="default" /> : null}
                {r.status !== "REJECTED" ? <CommandButton command="moderateCustomerReview" input={{ reviewId: r.id, status: "REJECTED" }} label={t("customerReviews.reject")} success={t("common.saved")} /> : null}
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
