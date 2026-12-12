"use client";

import { CUSTOMER_REVIEW_STATUSES } from "@lsc/constants";
import type { CustomerReviewDoc, GoogleReviewDoc } from "@lsc/shared-types";
import { orderBy } from "firebase/firestore";
import { CloudDownloadIcon, CopyIcon, FileTextIcon, LinkIcon, RefreshCwIcon, StarIcon, UnlinkIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
  clientConfigured: boolean;
  connected: boolean;
  source: "env" | "connected" | null;
  locationTitle: string | null;
  redirectUri: string;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  needsReconnect?: boolean;
  removed?: number;
  imported: number;
  historicalCount: number;
  diagnostics?: {
    redirectUri: string;
    redirectUriSource: string;
    expectedProductionRedirectUri: string;
    matchesExpectedProduction: boolean;
    clientIdPreview: string | null;
    clientSecretConfigured: boolean;
    scope: string;
    issues: string[];
  };
}

export function AdminReviews() {
  const { t } = useI18n();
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
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GbpCard status={status} onChange={refresh} />
        {/* Only when the bundled PDF export actually contains reviews to import. */}
        {status?.historicalCount ? (
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><FileTextIcon className="size-5" /> {t("adminReviews.historicalTitle")}</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-muted-foreground">{t("adminReviews.historicalBody", { count: status.historicalCount })}</p>
              <CommandButton command="importHistoricalReviews" input={{}} label={t("adminReviews.import")} success={t("adminReviews.imported")} onDone={refresh} />
            </CardContent>
          </Card>
        ) : null}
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

interface GbpLocationOption {
  accountId: string;
  accountName: string;
  locationId: string;
  title: string;
  address: string | null;
}

/** Google Business Profile connection: OAuth connect, location choice, manual sync, status. */
function GbpCard({ status, onChange }: { status: SyncStatus | null; onChange: () => void }) {
  const { t, locale } = useI18n();
  const params = useSearchParams();
  const [locations, setLocations] = useState<GbpLocationOption[] | null>(null);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const result = params?.get("gbp");
  const reason = params?.get("reason");

  useEffect(() => {
    if (result === "connected") toast.success(t("adminReviews.gbpConnected"));
    else if (result === "error") toast.error(reason === "client_not_configured" ? t("adminReviews.gbpNeedsClient") : `${t("adminReviews.gbpConnectFailed")} ${reason ?? ""}`);
  }, [result, reason, t]);

  const loadLocations = async () => {
    setLoadingLocations(true);
    const res = await runCommand<{ locations: GbpLocationOption[] }>("listGbpLocations");
    setLoadingLocations(false);
    if (!res.ok) return toast.error(res.error.message);
    setLocations(res.data.locations);
    if (!res.data.locations.length) toast.error(t("adminReviews.gbpNoLocations"));
  };
  const pick = async (l: GbpLocationOption) => {
    const res = await runCommand("selectGbpLocation", { accountId: l.accountId, locationId: l.locationId });
    if (!res.ok) return toast.error(res.error.message);
    toast.success(t("adminReviews.gbpLocationSaved", { name: l.title }));
    setLocations(null);
    onChange();
  };
  const disconnect = async () => {
    const res = await runCommand("disconnectGbp");
    if (!res.ok) return toast.error(res.error.message);
    toast.success(t("adminReviews.gbpDisconnected"));
    onChange();
  };

  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><CloudDownloadIcon className="size-5" /> {t("adminReviews.gbpTitle")}</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm" data-testid="review-sync-status">
        {!status ? (
          <div className="skeleton-shimmer h-32 rounded-lg bg-muted" />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span>{t("adminReviews.connection")}:</span>
              <Badge tone={status.configured ? "success" : status.connected ? "info" : "warning"}>
                {status.configured ? t("adminReviews.configured") : status.connected ? t("adminReviews.gbpChooseLocation") : !status.clientConfigured ? t("adminReviews.gbpNeedsClientShort") : t("adminReviews.notConfigured")}
              </Badge>
              {status.locationTitle ? <span className="font-medium">{status.locationTitle}</span> : null}
            </div>
            <p className="text-muted-foreground">
              {t("adminReviews.lastSuccess")}: {status.lastSuccessAt ? formatDateTime(status.lastSuccessAt, locale) : "—"} · {t("adminReviews.lastAttempt")}: {status.lastAttemptAt ? formatDateTime(status.lastAttemptAt, locale) : "—"}
            </p>
            {status.configured ? (
              <p className="text-xs text-success" data-testid="gbp-auto-sync-indicator">
                Automatic daily sync enabled (runs daily via /api/cron/sync-reviews).
              </p>
            ) : null}
            {result === "error" && reason ? (
              <div className="rounded-md border border-destructive/40 bg-destructive-soft px-3 py-2 text-xs text-destructive-soft-foreground" role="alert" data-testid="gbp-oauth-error">
                <p className="font-semibold">Google OAuth error: {reason}</p>
                {/redirect_uri_mismatch/i.test(reason) ? (
                  <p className="mt-1">
                    In Google Cloud Console → APIs &amp; Services → Credentials → Web OAuth Client → Authorised redirect URIs, add this exact URL:{" "}
                    <code className="rounded bg-background/80 px-1 py-0.5 font-mono">{status.redirectUri}</code>
                  </p>
                ) : null}
              </div>
            ) : null}
            {status.needsReconnect ? (
              <p className="rounded-md border border-warning/40 bg-warning-soft px-3 py-2 font-medium text-warning-soft-foreground" role="alert" data-testid="gbp-reconnect-banner">
                Google access has expired or was removed. Click “Reconnect” below and sign in with the Google account that manages the Business Profile.
              </p>
            ) : null}
            {status.lastError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-destructive-soft px-3 py-2 text-destructive-soft-foreground" role="alert">
                <span className="min-w-0 flex-1">{status.lastError}</span>
                {status.configured ? (
                  <CommandButton command="syncGoogleReviews" input={{}} label={<><RefreshCwIcon /> {t("common.retry")}</>} success={t("adminReviews.synced")} variant="outline" onDone={onChange} testId="gbp-retry-sync" />
                ) : null}
              </div>
            ) : null}
            {status.lastSuccessAt && typeof status.imported === "number" ? (
              <p className="text-muted-foreground" data-testid="gbp-sync-result">Last sync: {status.imported} reviews from Google{status.removed ? `, ${status.removed} removed on Google (hidden from the website)` : ""}. Syncs automatically every day.</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {status.clientConfigured && status.source !== "env" ? (
                <Button asChild variant={status.connected ? "outline" : "default"} size="sm">
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full navigation to the OAuth redirect route */}
                  <a href="/api/google/oauth/start" data-testid="gbp-connect"><LinkIcon /> {status.connected ? t("adminReviews.gbpReconnect") : t("adminReviews.gbpConnect")}</a>
                </Button>
              ) : null}
              {status.connected ? (
                <Button variant="outline" size="sm" onClick={() => void loadLocations()} disabled={loadingLocations}>{t("adminReviews.gbpPickLocation")}</Button>
              ) : null}
              <CommandButton command="syncGoogleReviews" input={{}} label={<><RefreshCwIcon /> {t("adminReviews.syncNow")}</>} success={t("adminReviews.synced")} disabled={!status.configured} onDone={onChange} />
              {status.source === "connected" ? (
                <Button variant="ghost" size="sm" onClick={() => void disconnect()}><UnlinkIcon /> {t("adminReviews.gbpDisconnect")}</Button>
              ) : null}
            </div>
            {locations?.length ? (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {locations.map((l) => (
                  <li key={`${l.accountId}/${l.locationId}`} className="flex items-center justify-between gap-3 p-2.5">
                    <span className="min-w-0"><span className="block truncate font-medium">{l.title}</span><span className="block truncate text-xs text-muted-foreground">{l.address ?? l.accountName}</span></span>
                    <Button size="sm" onClick={() => void pick(l)}>{t("adminReviews.gbpUseLocation")}</Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <details className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground" open={!status.clientConfigured || result === "error" || (status.diagnostics?.issues.length ?? 0) > 0}>
              <summary className="cursor-pointer font-medium text-foreground">OAuth configuration &amp; callback URI diagnostics</summary>
              <div className="mt-2 space-y-1.5">
                {!status.clientConfigured ? <p>{t("adminReviews.gbpSetupHint")}</p> : null}
                <p className="flex flex-wrap items-center gap-2">
                  <span>Redirect URI sent to Google:</span>
                  <code className="rounded bg-muted px-1.5 py-0.5 break-all text-foreground" data-testid="gbp-redirect-uri">{status.redirectUri}</code>
                  <button type="button" aria-label={t("dprofile.copy")} onClick={() => void navigator.clipboard?.writeText(status.redirectUri).then(() => toast.success(t("dprofile.copied")))}><CopyIcon className="size-3.5" /></button>
                </p>
                {status.diagnostics ? (
                  <>
                    <p>
                      Source: <code className="text-foreground">{status.diagnostics.redirectUriSource}</code> · Client ID:{" "}
                      <code className="text-foreground">{status.diagnostics.clientIdPreview ?? "missing"}</code> · Scope:{" "}
                      <code className="text-foreground">business.manage</code>
                    </p>
                    {status.diagnostics.issues.map((issue) => (
                      <p key={issue} className="text-warning-soft-foreground">• {issue}</p>
                    ))}
                  </>
                ) : null}
              </div>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}
