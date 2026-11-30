"use client";

import { BellIcon, BellOffIcon } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTranslation } from "@/lib/i18n/provider";

/** Notification centre. Real-time alerts are wired to Firestore in later phases; until then it is honestly empty. */
export function NotificationButton() {
  const t = useTranslation();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("shell.notifications")}
          data-testid="notifications-button"
          className="text-muted-foreground hover:text-foreground"
        >
          <BellIcon className="size-[18px]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">{t("shell.notifications")}</p>
        </div>
        <EmptyState
          size="compact"
          icon={BellOffIcon}
          title={t("shell.noNotifications")}
          description={t("shell.noNotificationsDescription")}
        />
      </PopoverContent>
    </Popover>
  );
}
