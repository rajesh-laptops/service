"use client";

import { MEDIA_ITEM_TYPES } from "@lsc/constants";
import type { MediaItemDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { ExternalLinkIcon, ImagesIcon, Loader2Icon, PlusIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ActionDialog } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { PortalPage } from "@/components/app/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useReady } from "@/features/admin/operations";
import { runCommand } from "@/lib/api/client";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { getUploadStatus, uploadFiles, type UploadStatus } from "@/lib/data/uploads";
import { notifyApiError } from "@/lib/feedback/notify";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";

const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

function MediaEditorDialog({ existing }: { existing?: MediaItemDoc }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<MediaItemDoc["type"]>(existing?.type ?? "instagram");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [caption, setCaption] = useState(existing?.caption ?? "");
  const [instagramUrl, setInstagramUrl] = useState(existing?.instagramUrl ?? "");
  const [storagePath, setStoragePath] = useState(existing?.storagePath ?? "");
  const [displayOrder, setDisplayOrder] = useState(String(existing?.displayOrder ?? 0));
  const [active, setActive] = useState(existing?.active ?? true);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<UploadStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folderKey] = useState(() => existing?.id ?? (globalThis.crypto?.randomUUID?.() ?? String(Date.now())).replace(/-/g, ""));

  useEffect(() => {
    if (!open) return;
    let live = true;
    void getUploadStatus().then((st) => {
      if (live) setUploadStatus(st);
    });
    return () => {
      live = false;
    };
  }, [open]);

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    const allowed = type === "video" ? VIDEO_TYPES : IMAGE_TYPES;
    const maxBytes = type === "video" ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
    if (!allowed.includes(file.type)) {
      setError(type === "video" ? t("mediaAdmin.invalidVideoType") : t("validation.fileType"));
      return;
    }
    if (file.size > maxBytes) {
      setError(type === "video" ? t("mediaAdmin.videoTooLarge") : t("validation.fileSize"));
      return;
    }
    setUploading(true);
    try {
      const paths = await uploadFiles([file], `gallery/${folderKey}`, type === "video" ? "video" : "image");
      if (paths[0]) setStoragePath(paths[0]);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("errors.generic"));
    } finally {
      setUploading(false);
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const payload = {
      ...(existing ? { mediaId: existing.id } : {}),
      type,
      title: title.trim(),
      caption: caption.trim() || undefined,
      instagramUrl: type === "instagram" ? instagramUrl.trim() : undefined,
      storagePath: type !== "instagram" ? storagePath.trim() || undefined : undefined,
      displayOrder: Number(displayOrder) || 0,
      active,
    };
    const parsed = S.upsertMediaItemSchema.safeParse(payload);
    if (!parsed.success) {
      setError(
        type === "instagram" && !S.INSTAGRAM_POST_RE.test(instagramUrl.trim())
          ? t("mediaAdmin.invalidInstagramUrl")
          : t("mediaAdmin.validationFailed"),
      );
      return;
    }
    setSaving(true);
    try {
      const res = await runCommand("upsertMediaItem", parsed.data);
      if (res.ok) {
        toast.success(t("common.saved"));
        setOpen(false);
        if (!existing) {
          setTitle("");
          setCaption("");
          setInstagramUrl("");
          setStoragePath("");
          setDisplayOrder("0");
          setActive(true);
        }
      } else {
        notifyApiError(t, res.error);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {existing ? (
          <Button variant="ghost" size="sm">
            {t("common.edit")}
          </Button>
        ) : (
          <Button size="default" data-testid="add-media-item">
            <PlusIcon className="size-4" /> {t("mediaAdmin.add")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{existing ? t("mediaAdmin.edit") : t("mediaAdmin.add")}</DialogTitle>
          <DialogDescription>{t("mediaAdmin.dialogHint")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          {error ? (
            <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-xs text-destructive-soft-foreground">
              {error}
            </p>
          ) : null}

          <div className="grid gap-1.5">
            <Label>{t("mediaAdmin.type")}</Label>
            <Select value={type} onValueChange={(v) => setType(v as MediaItemDoc["type"])}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MEDIA_ITEM_TYPES.map((mt) => (
                  <SelectItem key={mt} value={mt}>
                    {t(`mediaAdmin.types.${mt}` as TranslationKey)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="media-title">{t("mediaAdmin.titleLabel")}</Label>
            <Input
              id="media-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("mediaAdmin.titlePlaceholder")}
              required
            />
          </div>

          {type === "instagram" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="media-ig-url">{t("mediaAdmin.instagramUrl")}</Label>
              <Input
                id="media-ig-url"
                type="url"
                value={instagramUrl}
                onChange={(e) => setInstagramUrl(e.target.value)}
                placeholder="https://www.instagram.com/reel/XXXXXXXXXXX/"
                required
              />
              <p className="text-xs text-muted-foreground">{t("mediaAdmin.instagramHint")}</p>
            </div>
          ) : (
            <div className="grid gap-2">
              <Label htmlFor="media-file">{type === "video" ? t("mediaAdmin.uploadVideo") : t("mediaAdmin.uploadPhoto")}</Label>
              {uploadStatus && !uploadStatus.configured ? (
                <p className="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
                  {t("common.uploadsDisabled")}
                </p>
              ) : (
                <div className="flex items-center gap-2">
                  <Input
                    id="media-file"
                    type="file"
                    accept={type === "video" ? "video/mp4,video/webm,video/quicktime" : "image/jpeg,image/png,image/webp"}
                    disabled={uploading}
                    onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
                  />
                  {uploading ? <Loader2Icon className="size-4 shrink-0 animate-spin text-primary" /> : <UploadIcon className="size-4 shrink-0 text-muted-foreground" />}
                </div>
              )}
              {storagePath ? (
                <p className="truncate rounded-md bg-muted px-2.5 py-1.5 font-mono text-xs text-muted-foreground">{storagePath}</p>
              ) : null}
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="media-caption">{t("mediaAdmin.caption")}</Label>
            <Textarea
              id="media-caption"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              rows={2}
              placeholder={t("mediaAdmin.captionPlaceholder")}
            />
          </div>

          <div className="grid grid-cols-2 items-center gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="media-order">{t("mediaAdmin.displayOrder")}</Label>
              <Input
                id="media-order"
                type="number"
                min={0}
                max={9999}
                value={displayOrder}
                onChange={(e) => setDisplayOrder(e.target.value)}
              />
            </div>
            <label className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5 text-sm">
              <span>{t("mediaAdmin.activeLabel")}</span>
              <Switch checked={active} onCheckedChange={setActive} />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={saving || uploading}>
              {saving ? <Loader2Icon className="size-4 animate-spin" /> : null}
              {t("common.save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AdminMedia() {
  const { t } = useI18n();
  const { ready, has } = useReady();
  const state = useLiveCollection<MediaItemDoc>(
    ready && has("settings.manage") ? "mediaItems" : null,
    [orderBy("displayOrder", "asc")],
    [ready],
  );
  const canManage = has("settings.manage");

  return (
    <PortalPage
      title={t("nav.items.mediaGallery")}
      description={t("mediaAdmin.description")}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/gallery" target="_blank">
              <ExternalLinkIcon className="size-4" /> {t("mediaAdmin.viewPublic")}
            </Link>
          </Button>
          {canManage ? <MediaEditorDialog /> : null}
        </div>
      }
    >
      <LiveTable
        testId="media-table"
        state={state}
        csvName="media-gallery"
        searchText={(m) => `${m.title} ${m.caption ?? ""} ${m.instagramUrl ?? ""} ${m.type}`}
        empty={{ icon: ImagesIcon, title: t("mediaAdmin.empty") }}
        columns={[
          {
            id: "order",
            header: t("mediaAdmin.displayOrder"),
            cell: (m) => <span className="font-mono text-xs tabular-nums">{m.displayOrder}</span>,
            value: (m) => m.displayOrder,
            sortable: true,
          },
          {
            id: "title",
            header: t("mediaAdmin.titleLabel"),
            cell: (m) => (
              <div>
                <p className="font-medium">{m.title}</p>
                {m.caption ? <p className="max-w-xs truncate text-xs text-muted-foreground">{m.caption}</p> : null}
              </div>
            ),
            value: (m) => m.title,
            sortable: true,
          },
          {
            id: "type",
            header: t("mediaAdmin.type"),
            cell: (m) => (
              <Badge tone={m.type === "instagram" ? "info" : m.type === "video" ? "warning" : "neutral"}>
                {t(`mediaAdmin.types.${m.type}` as TranslationKey)}
              </Badge>
            ),
            value: (m) => m.type,
          },
          {
            id: "source",
            header: t("mediaAdmin.source"),
            cell: (m) =>
              m.instagramUrl ? (
                <a href={m.instagramUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                  Instagram <ExternalLinkIcon className="size-3" />
                </a>
              ) : (
                <span className="font-mono text-xs text-muted-foreground">{m.storagePath ?? "—"}</span>
              ),
          },
          {
            id: "active",
            header: t("common.status"),
            cell: (m) => (
              <Badge tone={m.active ? "success" : "neutral"}>
                {m.active ? t("mediaAdmin.published") : t("mediaAdmin.hidden")}
              </Badge>
            ),
            value: (m) => (m.active ? "published" : "hidden"),
          },
          {
            id: "actions",
            header: t("common.actions"),
            cell: (m) =>
              canManage ? (
                <div className="flex items-center gap-1">
                  <MediaEditorDialog existing={m} />
                  <ActionDialog
                    command="deleteMediaItem"
                    title={t("mediaAdmin.deleteTitle")}
                    description={t("mediaAdmin.deleteConfirm", { title: m.title })}
                    triggerLabel={t("common.delete")}
                    triggerVariant="ghost"
                    schema={S.deleteMediaItemSchema}
                    extra={{ mediaId: m.id }}
                    success={t("mediaAdmin.deleted")}
                    fields={[]}
                  />
                </div>
              ) : null,
          },
        ]}
      />
    </PortalPage>
  );
}
