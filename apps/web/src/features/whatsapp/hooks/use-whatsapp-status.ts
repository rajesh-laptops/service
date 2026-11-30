"use client";

import type { WhatsAppConnectionStatus } from "@lsc/shared-types";
import { AppError } from "@/lib/errors";
import { useAsyncResource } from "@/lib/data/use-async-resource";
import { fetchWhatsAppStatus } from "../api/whatsapp-repository";

export function useWhatsAppStatus() {
  return useAsyncResource<WhatsAppConnectionStatus>(async () => {
    const res = await fetchWhatsAppStatus();
    if (!res.ok) throw new AppError(res.error.code, res.error.message);
    return res.data;
  }, []);
}
