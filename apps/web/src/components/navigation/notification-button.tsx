"use client";

import { BellIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useShell } from "@/components/layouts/shell-context";
import { useAuth } from "@/features/auth/auth-provider";
import { useCommand } from "@/hooks/use-command";
import { useNotifications } from "@/features/notifications/use-notifications";
import { useI18n } from "@/lib/i18n/provider";
import { pushActiveOnThisDevice, showDeviceNotification } from "@/lib/notifications/device";

/** Real-time in-app notifications for the signed-in user (and the admin team inbox for admins). */
export function NotificationButton() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const { portal } = useShell();
  const isAdmin = profile?.role === "admin";
  const { mine, team } = useNotifications(profile?.uid ?? null, isAdmin);
  const markRead = useCommand("markNotificationRead", { silent: true });
  const items = [...(mine.data ?? []), ...(team.data ?? [])].sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)).slice(0, 25);
  const unread = items.filter((n) => !n.read).length;
  const router = useRouter();
  const bellRef = useRef<SVGSVGElement>(null);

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
      // One-shot bell wiggle (restart the CSS animation without re-rendering).
      const bell = bellRef.current;
      if (bell) {
        bell.classList.remove("animate-bell-ring");
        void bell.getBoundingClientRect();
        bell.classList.add("animate-bell-ring");
      }
      toast(n.title, {
        description: n.body,
        icon: <BellIcon className="size-4 text-primary" />,
        action: n.link ? { label: t("common.open"), onClick: () => { void markRead.run({ notificationId: n.id }); router.push(n.link!); } } : undefined,
      });
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(60);
      // Tab in the background and no web push on this device: show a system notification instead.
      if (document.visibilityState === "hidden" && !pushActiveOnThisDevice()) void showDeviceNotification({ id: n.id, title: n.title, body: n.body, link: n.link });
    }
  }, [items, mine.status, team.status, isAdmin, t, router, markRead]);

  return (
    <Button asChild variant="ghost" size="icon" aria-label={t("shell.notifications")} data-testid="notifications-button" className="relative text-muted-foreground hover:text-foreground">
      <Link href={`/${portal}/notifications`}>
        <BellIcon ref={bellRef} className="size-[18px]" />
        {unread > 0 ? <span className="animate-count-in absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-semibold text-white">{unread > 9 ? "9+" : unread}</span> : null}
      </Link>
    </Button>
  );
}
