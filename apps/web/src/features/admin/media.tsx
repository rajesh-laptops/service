"use client";

import { MEDIA_ITEM_TYPES } from "@lsc/constants";
import type { MediaItemDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { ExternalLinkIcon, ImagesIcon, Loader2Icon, PlusIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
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
import { useContentRole, WorkflowActions, WorkflowBadge } from "@/features/content/workflow-ui";
import { INSTAGRAM_PROFILE_URL } from "@/features/public/instagram-reels";
import { runCommand } from "@/lib/api/client";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { uploadFiles } from "@/lib/data/uploads";
import { notifyApiError } from "@/lib/feedback/notify";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";

const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

const GALLERY_CATEGORIES = ["Workshop", "Repairs", "Before & after", "Refurbished laptops", "Team", "Events"];

function MediaEditorDialog({ existing, defaultType = "instagram" }: { existing?: MediaItemDoc; defaultType?: MediaItemDoc["type"] }) {
  const { t } = useI18n();
  const { canPublish } = useContentRole();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<MediaItemDoc["type"]>(existing?.type ?? defaultType);
  const [category, setCategory] = useState(existing?.category ?? "");
  const [altText, setAltText] = useState(existing?.altText ?? "");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [caption, setCaption] = useState(existing?.caption ?? "");
  const [instagramUrl, setInstagramUrl] = useState(existing?.instagramUrl ?? "");
  const [storagePath, setStoragePath] = useState(existing?.storagePath ?? "");
  const [coverPath, setCoverPath] = useState(existing?.type === "instagram" ? (existing.thumbnailPath ?? "") : "");
  const [displayOrder, setDisplayOrder] = useState(String(existing?.displayOrder ?? 0));
  const [active, setActive] = useState(existing?.active ?? true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folderKey] = useState(() => existing?.id ?? (globalThis.crypto?.randomUUID?.() ?? String(Date.now())).replace(/-/g, ""));

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setType(existing?.type ?? defaultType);
      setCategory(existing?.category ?? "");
      setAltText(existing?.altText ?? "");
      setTitle(existing?.title ?? "");
      setCaption(existing?.caption ?? "");
      setInstagramUrl(existing?.instagramUrl ?? "");
      setStoragePath(existing?.storagePath ?? "");
      setCoverPath(existing?.type === "instagram" ? (existing.thumbnailPath ?? "") : "");
      setDisplayOrder(String(existing?.displayOrder ?? 0));
      setActive(existing?.active ?? true);
      setError(null);
    }
  };

  const handleFile = async (file: File | null, mode: "main" | "cover" | "previewVideo" = "main") => {
    if (!file) return;
    setError(null);
    const isVideo = mode === "previewVideo" || (type === "video" && mode === "main");
    const allowed = isVideo ? VIDEO_TYPES : IMAGE_TYPES;
    const maxBytes = isVideo ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
    if (!allowed.includes(file.type)) {
      setError(isVideo ? t("mediaAdmin.invalidVideoType") : t("validation.fileType"));
      return;
    }
    if (file.size > maxBytes) {
      setError(isVideo ? t("mediaAdmin.videoTooLarge") : t("validation.fileSize"));
      return;
    }
    setUploading(true);
    try {
      const paths = await uploadFiles([file], `gallery/${folderKey}`);
      if (paths[0]) (mode === "cover" ? setCoverPath : setStoragePath)(paths[0]);
    } catch {
      setError(t("errors.generic"));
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
      category: category.trim() || undefined,
      altText: altText.trim() || undefined,
      instagramUrl: type === "instagram" ? instagramUrl.trim() : undefined,
      storagePath: storagePath.trim() || undefined,
      ...(type === "instagram" && coverPath.trim() ? { thumbnailPath: coverPath.trim() } : {}),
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
          setCoverPath("");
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
    <Dialog open={open} onOpenChange={handleOpenChange}>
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

          <div className="grid grid-cols-1 gap-1.5">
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

          <div className="grid grid-cols-1 gap-1.5">
            <Label htmlFor="media-title">{t("mediaAdmin.titleLabel")}</Label>
            <Input
              id="media-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("mediaAdmin.titlePlaceholder")}
              required
            />
          </div>
          {type !== "instagram" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid grid-cols-1 gap-1.5">
                <Label htmlFor="media-category">Category</Label>
                <Input id="media-category" list="media-categories" value={category} onChange={(e) => setCategory(e.target.value)} maxLength={40} placeholder="e.g. Workshop" />
                <datalist id="media-categories">{GALLERY_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                <Label htmlFor="media-alt">Alt text (describes the image)</Label>
                <Input id="media-alt" value={altText} onChange={(e) => setAltText(e.target.value)} maxLength={160} placeholder="e.g. Technician replacing a laptop screen" />
              </div>
            </div>
          ) : null}
          {!canPublish ? <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">Saved as a draft. Submit it for approval — it appears on the website after a manager approves it.</p> : null}
          {type === "instagram" ? (
            <p className="rounded-lg bg-[#E1306C]/10 px-3 py-2 text-xs">This only adds the post to <strong>our website</strong>. Post it on Instagram (@rajesh_laptop_repairs) yourself first, then paste its link here.</p>
          ) : null}

          {type === "instagram" ? (
            <div className="grid grid-cols-1 gap-1.5">
              <Label htmlFor="media-ig-url">{t("mediaAdmin.instagramUrl")}</Label>
              <Input
                id="media-ig-url"
                type="url"
                value={instagramUrl}
                onChange={(e) => setInstagramUrl(e.target.value)}
                placeholder="https://www.instagram.com/reel/... or /p/..."
                required
              />
              <p className="text-xs text-muted-foreground">{t("mediaAdmin.instagramHint")}</p>
              <Label htmlFor="media-ig-cover" className="mt-2">Thumbnail image for the home page (optional — 9:16 for Reels, 4:5 for Posts)</Label>
              <div className="flex items-center gap-2">
                <Input id="media-ig-cover" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(e) => void handleFile(e.target.files?.[0] ?? null, "cover")} />
                {uploading ? <Loader2Icon className="size-4 shrink-0 animate-spin text-primary" /> : <UploadIcon className="size-4 shrink-0 text-muted-foreground" />}
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">{coverPath ? "Custom thumbnail added." : "Without a thumbnail, Instagram's official embed preview is shown."}</p>
                {coverPath ? (
                  <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setCoverPath("")}>
                    Remove
                  </Button>
                ) : null}
              </div>
              <Label htmlFor="media-ig-preview-video" className="mt-2">Hover preview clip for 9:16 Reels (optional — short MP4/WebM)</Label>
              <div className="flex items-center gap-2">
                <Input id="media-ig-preview-video" type="file" accept="video/mp4,video/webm,video/quicktime" disabled={uploading} onChange={(e) => void handleFile(e.target.files?.[0] ?? null, "previewVideo")} />
                {uploading ? <Loader2Icon className="size-4 shrink-0 animate-spin text-primary" /> : <UploadIcon className="size-4 shrink-0 text-muted-foreground" />}
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">{storagePath ? "Preview video added (auto-plays muted on hover / scroll)." : "Optional short vertical clip that plays muted when hovering a Reel."}</p>
                {storagePath ? (
                  <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setStoragePath("")}>
                    Remove
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              <Label htmlFor="media-file">{type === "video" ? t("mediaAdmin.uploadVideo") : t("mediaAdmin.uploadPhoto")}</Label>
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
              {storagePath ? (
                <p className="truncate rounded-md bg-muted px-2.5 py-1.5 font-mono text-xs text-muted-foreground">{storagePath}</p>
              ) : null}
            </div>
          )}

          <div className="grid grid-cols-1 gap-1.5">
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
            <div className="grid grid-cols-1 gap-1.5">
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
            {canPublish ? (
              <label className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5 text-sm">
                <span>{t("mediaAdmin.activeLabel")}</span>
                <Switch checked={active} onCheckedChange={setActive} />
              </label>
            ) : null}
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

/** Add several gallery photos at once — each becomes its own gallery item (optimised on upload). */
function BulkPhotoUpload() {
  const { canPublish } = useContentRole();
  const [busy, setBusy] = useState<string | null>(null);
  const onFiles = async (list: FileList | null) => {
    const files = Array.from(list ?? []).slice(0, 20);
    if (!files.length) return;
    const key = (globalThis.crypto?.randomUUID?.() ?? String(Date.now())).replace(/-/g, "");
    let saved = 0;
    let failed = 0;
    try {
      setBusy(`Uploading ${files.length} photo${files.length > 1 ? "s" : ""}…`);
      const paths = await uploadFiles(files, `gallery/${key}`);
      for (const [i, storagePath] of paths.entries()) {
        setBusy(`Saving ${i + 1} of ${paths.length}…`);
        const name = files[i]?.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 80) || `Photo ${i + 1}`;
        const res = await runCommand("upsertMediaItem", { type: "photo", title: name, storagePath, displayOrder: 0, active: canPublish });
        if (res.ok) saved += 1;
        else failed += 1;
      }
      failed += files.length - paths.length;
    } catch {
      failed = files.length - saved;
    } finally {
      setBusy(null);
    }
    if (saved) toast.success(`${saved} photo${saved > 1 ? "s" : ""} added${canPublish ? "" : " as drafts — submit them for approval"}.`);
    if (failed) toast.error(`${failed} photo${failed > 1 ? "s" : ""} could not be uploaded. Please try again.`);
  };
  return (
    <Button asChild variant="outline" disabled={!!busy}>
      <label className="cursor-pointer" data-testid="media-bulk-upload">
        {busy ? <Loader2Icon className="size-4 animate-spin" /> : <UploadIcon className="size-4" />}
        {busy ?? "Add many photos"}
        <input type="file" multiple accept="image/*" className="sr-only" disabled={!!busy} onChange={(e) => { void onFiles(e.target.files); e.target.value = ""; }} />
      </label>
    </Button>
  );
}

/**
 * Website media. `only` shows just the gallery (photos/videos) or just Instagram entries — the
 * staff portal has one screen for each. Instagram entries are shown newest first.
 */
export function AdminMedia({ only }: { only?: "gallery" | "instagram" } = {}) {
  const { t } = useI18n();
  const { ready } = useReady();
  const { canAuthor, canPublish, uid } = useContentRole();
  const all = useLiveCollection<MediaItemDoc>(
    ready && canAuthor ? "mediaItems" : null,
    [orderBy("displayOrder", "asc")],
    [ready, canAuthor],
  );
  const state = all.data
    ? { ...all, data: all.data.filter((m) => (only === "instagram" ? m.type === "instagram" : only === "gallery" ? m.type !== "instagram" : true)).sort((a, b) => (only === "instagram" ? ((b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0) - ((a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0) : 0)) }
    : all;
  const canManage = canAuthor;
  const canEdit = (m: MediaItemDoc) => canPublish || ((m.createdByUid ?? (m as { createdBy?: string }).createdBy) === uid && !m.active && m.workflow !== "approved");

  return (
    <PortalPage
      title={only === "instagram" ? "Instagram posts" : only === "gallery" ? "Gallery" : t("nav.items.mediaGallery")}
      description={t("mediaAdmin.description")}
      actions={
        <div className="flex flex-wrap gap-2">
          {only === "instagram" ? (
            <Button asChild variant="outline"><a href={INSTAGRAM_PROFILE_URL} target="_blank" rel="noopener noreferrer"><ExternalLinkIcon className="size-4" /> Open @rajesh_laptop_repairs</a></Button>
          ) : null}
          <Button asChild variant="outline">
            <Link href="/gallery" target="_blank">
              <ExternalLinkIcon className="size-4" /> {t("mediaAdmin.viewPublic")}
            </Link>
          </Button>
          {canManage && only !== "instagram" ? <BulkPhotoUpload /> : null}
          {canManage ? <MediaEditorDialog defaultType={only === "gallery" ? "photo" : "instagram"} /> : null}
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
                <div className="flex flex-wrap items-center gap-1.5">
                  <a href={m.instagramUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                    Instagram <ExternalLinkIcon className="size-3" />
                  </a>
                  {m.storagePath ? <Badge tone="success">Hover clip</Badge> : null}
                  {m.thumbnailPath ? <Badge tone="neutral">Cover</Badge> : null}
                </div>
              ) : (
                <span className="font-mono text-xs text-muted-foreground">{m.storagePath ?? "—"}</span>
              ),
          },
          {
            id: "active",
            header: t("common.status"),
            cell: (m) => (
              <div className="flex flex-col items-start gap-1">
                <WorkflowBadge doc={m} live={m.active} />
                {m.createdByName ? <span className="text-[11px] text-muted-foreground">by {m.createdByName}</span> : null}
              </div>
            ),
            value: (m) => (m.active ? "published" : "hidden"),
          },
          {
            id: "actions",
            header: t("common.actions"),
            cell: (m) =>
              canManage ? (
                <div className="flex flex-wrap items-center gap-1">
                  <WorkflowActions type={m.type === "instagram" ? "instagram" : "gallery"} doc={m} live={m.active} compact />
                  {canEdit(m) ? <MediaEditorDialog existing={m} /> : null}
                  {canEdit(m) ? <ActionDialog
                    command="deleteMediaItem"
                    title={t("mediaAdmin.deleteTitle")}
                    description={t("mediaAdmin.deleteConfirm", { title: m.title })}
                    triggerLabel={t("common.delete")}
                    triggerVariant="ghost"
                    schema={S.deleteMediaItemSchema}
                    extra={{ mediaId: m.id }}
                    success={t("mediaAdmin.deleted")}
                    fields={[]}
                  /> : null}
                </div>
              ) : null,
          },
        ]}
      />
    </PortalPage>
  );
}
