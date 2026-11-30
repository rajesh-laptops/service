"use client";

import { orderBy, where } from "firebase/firestore";
import type { InAppNotificationDoc } from "@lsc/shared-types";
import { useLiveCollection } from "@/lib/data/firestore-hooks";

/** Personal notifications plus, for admins, the shared admin feed. */
export function useNotifications(uid: string | null, isAdmin: boolean) {
  const mine = useLiveCollection<InAppNotificationDoc>(uid ? "notifications" : null, uid ? [where("recipientUid", "==", uid), orderBy("createdAt", "desc")] : [], [uid], 20);
  const team = useLiveCollection<InAppNotificationDoc>(isAdmin ? "notifications" : null, [where("recipientRole", "==", "admin"), orderBy("createdAt", "desc")], [isAdmin], 20);
  return { mine, team };
}
