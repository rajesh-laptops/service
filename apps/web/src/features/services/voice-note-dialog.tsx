"use client";

import type { ServiceJobDoc } from "@lsc/shared-types";
import { MicIcon } from "lucide-react";
import { useState } from "react";
import { VoiceRecorder } from "@/components/app/voice-recorder";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useCommand } from "@/hooks/use-command";
import { useI18n } from "@/lib/i18n/provider";

/**
 * Record a voice note in the app and save it to this repair's internal timeline (staff/admin only).
 * The audio is stored under customers/{customerId}/services/{serviceId}/voice.
 */
export function VoiceNoteDialog({ job }: { job: ServiceJobDoc & { id: string } }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const save = useCommand("addServiceTimelineEvent", { success: t("voice.saved") });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setNote("");
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" data-testid="action-voice-note">
          <MicIcon /> {t("voice.record")}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{t("voice.title")} · {job.repairId ?? job.code}</DialogTitle>
          <DialogDescription>{t("voice.description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="voice-note-text" className="text-sm font-medium">
              {t("voice.noteLabel")}
            </label>
            <Input id="voice-note-text" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </div>
          <VoiceRecorder
            folder={`customers/${job.customerId}/services/${job.id}/voice`}
            onSaved={async (url) => {
              const res = await save.run({ serviceId: job.id, note: note.trim().length >= 2 ? note.trim() : t("voice.defaultNote"), visibility: "internal", attachments: [url] });
              if (!res.ok) throw new Error(res.error.message);
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
