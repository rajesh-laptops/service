"use client";

import { orderBy, where } from "firebase/firestore";
import { BellIcon, BellOffIcon } from "lucide-react";
import Link from "next/link";
import type { InAppNotificationDoc } from "@lsc/shared-types";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/features/auth/auth-provider";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { useI18n } from "@/lib/i18n/provider";
import { formatRelative } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

/** Real-time in-app notifications for the signed-in user (and the admin team inbox for admins). */
export function NotificationButton() {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const mine = useLiveCollection<InAppNotificationDoc>(profile ? "notifications" : null, profile ? [where("recipientUid", "==", profile.uid), orderBy("createdAt", "desc")] : [], [profile?.uid], 20);
  const team = useLiveCollection<InAppNotificationDoc>(isAdmin ? "notifications" : null, [where("recipientRole", "==", "admin"), orderBy("createdAt", "desc")], [isAdmin], 20);
  const markRead = useCommand("markNotificationRead", { silent: true });
  const items = [...(mine.data ?? []), ...(team.data ?? [])].sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)).slice(0, 25);
  const unread = items.filter((n) => !n.read).length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("shell.notifications")} data-testid="notifications-button" className="relative text-muted-foreground hover:text-foreground">
          <BellIcon className="size-[18px]" />
          {unread > 0 ? <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-semibold text-white">{unread > 9 ? "9+" : unread}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">{t("shell.notifications")}</p>
        </div>
        {items.length === 0 ? (
          <EmptyState size="compact" icon={BellOffIcon} title={t("shell.noNotifications")} />
        ) : (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto">
            {items.map((n) => (
              <li key={n.id}>
                <Link
                  href={n.link ?? "#"}
                  onClick={() => (!n.read ? void markRead.run({ notificationId: n.id }) : undefined)}
                  className={cn("block px-4 py-3 text-left transition-colors hover:bg-accent", !n.read && "bg-primary-soft/40")}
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
