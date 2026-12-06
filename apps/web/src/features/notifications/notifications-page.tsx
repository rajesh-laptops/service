"use client";

import { BellOffIcon, CheckCheckIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PortalPage } from "@/components/app/page";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-provider";
import { useNotifications } from "@/features/notifications/use-notifications";
import { useCommand } from "@/hooks/use-command";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { formatDateTime, formatRelative } from "@/lib/utils/format";

/** Full-page notifications for every role (admin, staff, dealer), live from Firestore. */
export function NotificationsPage() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const { mine, team } = useNotifications(profile?.uid ?? null, isAdmin, 100);
  const markRead = useCommand("markNotificationRead", { silent: true });
  const [tab, setTab] = useState<"all" | "unread">("all");
  const all = [...(mine.data ?? []), ...(team.data ?? [])].sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  const unread = all.filter((n) => !n.read);
  const items = tab === "unread" ? unread : all;
  const loading = mine.status === "loading";
  return (
    <PortalPage
      title={t("shell.notifications")}
      description={unread.length ? t("notificationsPage.unreadCount", { n: unread.length }) : t("notificationsPage.allRead")}
      actions={unread.length ? (
        <Button variant="outline" onClick={() => unread.forEach((n) => void markRead.run({ notificationId: n.id }))}>
          <CheckCheckIcon /> {t("shell.markAllRead")}
        </Button>
      ) : undefined}
    >
      <div className="flex gap-2" role="tablist">
        {(["all", "unread"] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn("press-effect rounded-full border px-4 py-1.5 text-sm font-medium transition-colors", tab === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
            {k === "all" ? t("notificationsPage.all") : `${t("notificationsPage.unread")}${unread.length ? ` (${unread.length})` : ""}`}
          </button>
        ))}
      </div>
      <Card className="overflow-hidden p-0">
        {loading ? (
          <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="skeleton-shimmer h-14 rounded-lg" />)}</div>
        ) : items.length === 0 ? (
          <EmptyState icon={BellOffIcon} title={tab === "unread" ? t("notificationsPage.allRead") : t("shell.noNotifications")} />
        ) : (
          <ul className="stagger-children divide-y divide-border" data-testid="notifications-list">
            {items.map((n) => {
              const body = (
                <>
                  <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-primary")} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm", n.read ? "font-medium text-foreground/80" : "font-semibold")}>{n.title}</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{n.body}</span>
                    <span className="mt-1 block text-xs text-muted-foreground" title={n.createdAt ? formatDateTime(n.createdAt.toDate(), locale) : ""}>
                      {n.createdAt ? formatRelative(n.createdAt.toDate(), locale) : ""}
                    </span>
                  </span>
                  {n.link ? <ChevronRightIcon className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
                </>
              );
              const cls = cn("flex w-full items-start gap-3 px-4 py-4 text-left transition-colors hover:bg-muted/40 active:bg-muted/60", !n.read && "bg-primary-soft/30");
              const onOpen = () => (!n.read ? void markRead.run({ notificationId: n.id }) : undefined);
              return (
                <li key={n.id}>
                  {n.link ? <Link href={n.link} onClick={onOpen} className={cls}>{body}</Link> : <button type="button" onClick={onOpen} className={cls}>{body}</button>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </PortalPage>
  );
}
