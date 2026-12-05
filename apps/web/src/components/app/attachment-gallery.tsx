"use client";

import { ExternalLinkIcon, FileIcon, ImageOffIcon, ZoomInIcon } from "lucide-react";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n/provider";

function isHttpsUrl(ref: string): boolean {
  return /^https:\/\/[^\s]+$/i.test(ref);
}

/** Voice notes and audio attachments (recorded voice notes are always stored under a /voice/ folder). */
export function isAudioUrl(ref: string): boolean {
  const clean = (ref.split("?")[0] ?? ref).toLowerCase();
  return /\/voice\//.test(clean) || /\.(webm|ogg|oga|mp3|m4a|aac|wav|weba)$/.test(clean);
}

function displayLabel(ref: string): string {
  const clean = ref.split("?")[0] ?? ref;
  return clean.split("/").pop() || ref;
}

function ThumbnailCard({ url, onSelect }: { url: string; onSelect: (url: string) => void }) {
  const { t } = useI18n();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = displayLabel(url);

  if (failed) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="flex h-20 w-24 flex-col items-center justify-center gap-1 rounded-lg border border-border bg-muted/50 px-2 text-center text-[11px] text-muted-foreground hover:bg-muted"
      >
        <ImageOffIcon className="size-4" />
        <span className="w-full truncate">{name}</span>
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(url)}
      className="group relative h-20 w-24 overflow-hidden rounded-lg border border-border bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={name}
      title={name}
    >
      {!loaded ? <span className="absolute inset-0 animate-pulse bg-muted" aria-hidden="true" /> : null}
      {/* eslint-disable-next-line @next/next/no-img-element -- External provider HTTPS attachment URL */}
      <img
        src={url}
        alt={name}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover transition-opacity ${loaded ? "opacity-100" : "opacity-0"}`}
      />
      <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition-all group-hover:bg-black/35 group-hover:opacity-100">
        <ZoomInIcon className="size-4" aria-hidden="true" />
        <span className="sr-only">{t("common.open")}</span>
      </span>
    </button>
  );
}

/**
 * Renders uploaded HTTPS image thumbnails with loading/error states and a lightbox dialog.
 * Legacy relative storage paths are shown as non-broken filename chips without calling Firebase Storage.
 */
export function AttachmentGallery({ items, className }: { items?: readonly string[] | null; className?: string }) {
  const { t } = useI18n();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const list = (items ?? []).filter(Boolean);
  if (!list.length) return null;

  const audioItems = list.filter((x) => isHttpsUrl(x) && isAudioUrl(x));
  const httpsItems = list.filter((x) => isHttpsUrl(x) && !isAudioUrl(x));
  const legacyItems = list.filter((x) => !isHttpsUrl(x));

  return (
    <div className={className ?? "mt-2 space-y-2"} data-testid="attachment-gallery">
      {audioItems.map((url) => (
        <audio key={url} controls preload="none" src={url} className="h-10 w-full max-w-sm" aria-label={t("voice.player")}>
          <a href={url} target="_blank" rel="noreferrer">{displayLabel(url)}</a>
        </audio>
      ))}
      {httpsItems.length ? (
        <div className="flex flex-wrap gap-2">
          {httpsItems.map((url) => (
            <ThumbnailCard key={url} url={url} onSelect={setPreviewUrl} />
          ))}
        </div>
      ) : null}
      {legacyItems.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {legacyItems.map((ref) => (
            <li key={ref} className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-1 text-xs text-muted-foreground">
              <FileIcon className="size-3 shrink-0" />
              <span className="max-w-[200px] truncate">{displayLabel(ref)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <Dialog open={!!previewUrl} onOpenChange={(o) => !o && setPreviewUrl(null)}>
        <DialogContent className="max-w-3xl" closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{previewUrl ? displayLabel(previewUrl) : ""}</DialogTitle>
            <DialogDescription className="sr-only">{previewUrl ?? ""}</DialogDescription>
          </DialogHeader>
          {previewUrl ? (
            <div className="space-y-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- External provider HTTPS attachment URL */}
              <img src={previewUrl} alt={displayLabel(previewUrl)} className="max-h-[70vh] w-full rounded-lg bg-muted object-contain" />
              <div className="flex justify-end">
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  {t("common.open")} <ExternalLinkIcon className="size-3.5" />
                </a>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
