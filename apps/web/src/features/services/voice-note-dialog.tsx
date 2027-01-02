"use client";

import type { ServiceJobDoc } from "@lsc/shared-types";
import { FileTextIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCommand } from "@/hooks/use-command";
import { useI18n } from "@/lib/i18n/provider";

export function VoiceNoteDialog({ job }: { job: ServiceJobDoc & { id: string } }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const save = useCommand("addServiceTimelineEvent", { success: t("common.saved") });
  const submit = async () => {
    const res = await save.run({ serviceId: job.id, note: note.trim(), visibility: "internal", attachments: [] });
    if (res.ok) { setNote(""); setOpen(false); }
  };
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button size="sm" variant="ghost"><FileTextIcon /> {t("common.notes")}</Button></DialogTrigger>
    <DialogContent closeLabel={t("common.close")}>
      <DialogTitle>{t("common.notes")} · {job.repairId ?? job.code}</DialogTitle>
      <Label htmlFor="repair-written-note">{t("common.notes")}</Label>
      <Textarea id="repair-written-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      <Button disabled={note.trim().length < 2 || save.pending} onClick={() => void submit()}>{t("common.save")}</Button>
    </DialogContent>
  </Dialog>;
}
