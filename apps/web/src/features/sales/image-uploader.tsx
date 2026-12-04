"use client";

import { MAX_PRODUCT_IMAGE_BYTES, MAX_PRODUCT_IMAGES, PRODUCT_IMAGE_TYPES } from "@lsc/constants";
import { ChevronLeftIcon, ChevronRightIcon, ImagePlusIcon, StarIcon, Trash2Icon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ApiResponse } from "@lsc/shared-types";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { StorageImage } from "./shared";

interface Uploading {
  key: string;
  name: string;
  percent: number;
  preview: string;
}

/**
 * Upload one photo through the authenticated `/api/uploads` route (Cloudinary, Cloudflare R2 or
 * Vercel Blob — never Firebase Storage), reporting progress. Resolves to the stored HTTPS URL.
 */
async function uploadWithProgress(file: File, folder: string, onProgress: (percent: number) => void): Promise<string> {
  const token = await getFirebaseAuth().currentUser?.getIdToken().catch(() => null);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => reject(new Error("Network error"));
    xhr.onload = () => {
      let body: ApiResponse<{ url: string }> | null = null;
      try {
        body = JSON.parse(xhr.responseText) as ApiResponse<{ url: string }>;
      } catch {
        body = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && body?.ok) resolve(body.data.url);
      else reject(new Error(body && !body.ok ? body.error.message : `Upload failed (${xhr.status})`));
    };
    const form = new FormData();
    form.set("file", file);
    form.set("folder", folder);
    form.set("kind", "image");
    xhr.send(form);
  });
}

/**
 * Multi-photo uploader for a listing. Files are stored by the configured media provider under
 * dealers/{dealerId}/products/{productId}/ (enforced by /api/uploads and the save command);
 * only the resulting URLs are saved on the listing. images[0] is the main photo.
 */
export function ProductImageUploader({
  dealerId,
  productId,
  value,
  onChange,
  onBusyChange,
  disabled,
  invalid,
}: {
  dealerId: string;
  productId: string;
  value: string[];
  onChange: (paths: string[]) => void;
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const { t } = useI18n();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<Uploading[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  const accept = async (files: FileList | null) => {
    if (!files?.length) return;
    const problems: string[] = [];
    const room = MAX_PRODUCT_IMAGES - latest.current.length - uploading.length;
    const chosen: File[] = [];
    for (const file of Array.from(files)) {
      if (!(PRODUCT_IMAGE_TYPES as readonly string[]).includes(file.type)) problems.push(t("sales.images.fileType", { name: file.name }));
      else if (file.size > MAX_PRODUCT_IMAGE_BYTES) problems.push(t("sales.images.fileSize", { name: file.name }));
      else chosen.push(file);
    }
    if (chosen.length > room) {
      problems.push(t("sales.images.max", { count: MAX_PRODUCT_IMAGES }));
      chosen.splice(Math.max(0, room));
    }
    setErrors(problems);
    if (!chosen.length) return;

    const batch = chosen.map((file) => ({ file, key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, preview: URL.createObjectURL(file) }));
    setUploading((u) => [...u, ...batch.map((b) => ({ key: b.key, name: b.file.name, percent: 0, preview: b.preview }))]);
    onBusyChange?.(true);

    await Promise.all(
      batch.map(
        ({ file, key, preview }) =>
          new Promise<void>((resolve) => {
            const folder = `dealers/${dealerId}/products/${productId}`;
            void uploadWithProgress(file, folder, (percent) => setUploading((u) => u.map((x) => (x.key === key ? { ...x, percent } : x))))
              .then((url) => {
                latest.current = [...latest.current, url];
                onChange(latest.current);
              })
              .catch((err: unknown) => {
                setErrors((e) => [...e, `${t("sales.images.failed", { name: file.name })}${err instanceof Error && err.message ? ` — ${err.message}` : ""}`]);
              })
              .finally(() => {
                setUploading((u) => u.filter((x) => x.key !== key));
                URL.revokeObjectURL(preview);
                resolve();
              });
          }),
      ),
    );
    onBusyChange?.(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  const makePrimary = (i: number) => onChange([value[i]!, ...value.filter((_, k) => k !== i)]);
  const remove = (i: number) => onChange(value.filter((_, k) => k !== i));

  const full = value.length + uploading.length >= MAX_PRODUCT_IMAGES;

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{t("sales.images.hint", { count: MAX_PRODUCT_IMAGES })}</p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-live="polite">
        {value.map((path, i) => (
          <li key={path} className={cn("group relative overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow hover:shadow-md", i === 0 ? "border-primary ring-2 ring-primary/20" : "border-border")}>
            <StorageImage path={path} alt={t("sales.images.photo", { index: i + 1 })} className="aspect-[4/3] w-full" />
            {i === 0 ? (
              <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
                <StarIcon className="size-3" aria-hidden /> {t("sales.images.primary")}
              </span>
            ) : null}
            <div className="flex items-center justify-between gap-1 border-t border-border bg-card/95 p-1">
              <div className="flex">
                <Button type="button" size="icon-sm" variant="ghost" disabled={disabled || i === 0} onClick={() => move(i, -1)} aria-label={t("sales.images.moveLeft")} title={t("sales.images.moveLeft")}>
                  <ChevronLeftIcon />
                </Button>
                <Button type="button" size="icon-sm" variant="ghost" disabled={disabled || i === value.length - 1} onClick={() => move(i, 1)} aria-label={t("sales.images.moveRight")} title={t("sales.images.moveRight")}>
                  <ChevronRightIcon />
                </Button>
              </div>
              <div className="flex">
                {i !== 0 ? (
                  <Button type="button" size="icon-sm" variant="ghost" disabled={disabled} onClick={() => makePrimary(i)} aria-label={t("sales.images.makePrimary")} title={t("sales.images.makePrimary")}>
                    <StarIcon />
                  </Button>
                ) : null}
                <Button type="button" size="icon-sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={disabled} onClick={() => remove(i)} aria-label={t("sales.images.remove")} title={t("sales.images.remove")}>
                  <Trash2Icon />
                </Button>
              </div>
            </div>
          </li>
        ))}
        {uploading.map((u) => (
          <li key={u.key} className="relative overflow-hidden rounded-xl border border-dashed border-border bg-card">
            {/* Local object-URL preview while the upload runs. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={u.preview} alt="" className="aspect-[4/3] w-full object-cover opacity-60" />
            <div className="space-y-1 p-2">
              <p className="truncate text-xs text-muted-foreground">{t("sales.images.uploading", { name: u.name, percent: u.percent })}</p>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={u.percent} aria-valuemin={0} aria-valuemax={100} aria-label={u.name}>
                <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${u.percent}%` }} />
              </div>
            </div>
          </li>
        ))}
        {!full ? (
          <li>
            <label
              htmlFor={inputId}
              className={cn(
                "flex aspect-[4/3] h-full min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm font-medium text-muted-foreground transition-colors hover:border-primary hover:bg-primary-soft/40 hover:text-primary focus-within:ring-2 focus-within:ring-ring",
                invalid ? "border-destructive text-destructive" : "border-border",
                disabled && "pointer-events-none opacity-50",
              )}
            >
              <ImagePlusIcon className="size-6" aria-hidden />
              {t("sales.images.add")}
              <input ref={inputRef} id={inputId} type="file" accept={PRODUCT_IMAGE_TYPES.join(",")} multiple className="sr-only" disabled={disabled} onChange={(e) => void accept(e.target.files)} />
            </label>
          </li>
        ) : null}
      </ul>
      {value.length === 0 && uploading.length === 0 ? <p className="text-xs text-muted-foreground">{t("sales.images.none")}</p> : null}
      {errors.length ? (
        <ul className="space-y-1 text-sm text-destructive" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
