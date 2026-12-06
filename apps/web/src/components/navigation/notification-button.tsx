"use client";

import { BellIcon, BellOffIcon, CheckCheckIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/features/auth/auth-provider";
import { useCommand } from "@/hooks/use-command";
import { useNotifications } from "@/features/notifications/use-notifications";
import { useI18n } from "@/lib/i18n/provider";
import { formatRelative } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

/** Real-time in-app notifications for the signed-in user (and the admin team inbox for admins). */
export function NotificationButton() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const { mine, team } = useNotifications(profile?.uid ?? null, isAdmin);
  const markRead = useCommand("markNotificationRead", { silent: true });
  const items = [...(mine.data ?? []), ...(team.data ?? [])].sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)).slice(0, 25);
  const unread = items.filter((n) => !n.read).length;
  const router = useRouter();

  // Live preview: a new notification pops up as a toast on every screen (admin, staff, dealer),
  // so nobody has to open the bell to see it. Existing ones on first load are not re-announced.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (mine.status === "loading" || (isAdmin && team.status === "loading")) return;
    if (!seen.current) {
      seen.current = new Set(items.map((n) => n.id));
      return;
    }
    for (const n of items) {
      if (seen.current.has(n.id)) continue;
      seen.current.add(n.id);
      if (n.read) continue;
      toast(n.title, {
        description: n.body,
        icon: <BellIcon className="size-4 text-primary" />,
        action: n.link ? { label: t("common.open"), onClick: () => { void markRead.run({ notificationId: n.id }); router.push(n.link!); } } : undefined,
      });
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(60);
    }
  }, [items, mine.status, team.status, isAdmin, t, router, markRead]);

  const markAll = () => {
    for (const n of items) if (!n.read) void markRead.run({ notificationId: n.id });
  };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("shell.notifications")} data-testid="notifications-button" className="relative text-muted-foreground hover:text-foreground">
          <BellIcon className="size-[18px]" />
          {unread > 0 ? <span className="animate-count-in absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-semibold text-white">{unread > 9 ? "9+" : unread}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[calc(100vw-1rem)] max-w-sm p-0 sm:w-96">
        <div className="border-b border-border px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">{t("shell.notifications")}{unread > 0 ? <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary-soft-foreground">{unread}</span> : null}</p>
            {unread > 0 ? <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={markAll}><CheckCheckIcon className="size-3.5" /> {t("shell.markAllRead")}</Button> : null}
          </div>
        </div>
        {items.length === 0 ? (
          <EmptyState size="compact" icon={BellOffIcon} title={t("shell.noNotifications")} />
        ) : (
          <ul className="stagger-children max-h-[70vh] divide-y divide-border overflow-y-auto overscroll-contain sm:max-h-96">
            {items.map((n) => (
              <li key={n.id}>
                <Link
                  href={n.link ?? "#"}
                  onClick={() => (!n.read ? void markRead.run({ notificationId: n.id }) : undefined)}
                  className={cn("block px-4 py-3.5 text-left transition-colors hover:bg-accent active:bg-accent", !n.read && "border-l-2 border-primary bg-primary-soft/40")}
                >
                  <p className="text-[13px] font-medium">{n.title}</p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{n.body}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{n.createdAt ? formatRelative(n.createdAt.toDate(), locale) : ""}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
