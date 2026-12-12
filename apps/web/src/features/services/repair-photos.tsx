"use client";

import type { ServicePhotoDoc } from "@lsc/shared-types";
import { orderBy } from "firebase/firestore";
import { CameraIcon, CameraOffIcon, ImagePlusIcon, ImagesIcon, Loader2Icon, RefreshCwIcon, Trash2Icon, XIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import { runCommand } from "@/lib/api/client";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { uploadFiles } from "@/lib/data/uploads";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";

export const PHOTO_CATEGORIES = ["condition", "damage", "progress", "component", "completed", "other"] as const;
type Category = (typeof PHOTO_CATEGORIES)[number];
const MAX_PHOTOS = 20;
const MAX_EDGE = 1920;

interface Pending {
  id: string;
  file: File;
  preview: string;
}

/**
 * Laptop photos for one repair, live for everyone who can see it. Admin and staff (and the
 * owning dealer) can add photos by camera or from the device, preview and remove them before
 * saving, and attach many at once. The camera is requested only when "Take photo" is tapped.
 */
export function RepairPhotos({ serviceId, canAdd }: { serviceId: string; canAdd: boolean }) {
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const photos = useLiveCollection<ServicePhotoDoc>(`serviceJobs/${serviceId}/photos`, [orderBy("createdAt", "desc")], [serviceId], 300);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Category | "all">("all");
  const [viewing, setViewing] = useState<ServicePhotoDoc | null>(null);
  // Photos taken at registration before they were copied into this gallery live only on the intake
  // checklist; show them here too (admin/staff), skipping any already in the gallery.
  const intake = useLiveDoc<{ photos?: string[]; receivedBy?: string; receivedByUid?: string; receivedAt?: ServicePhotoDoc["createdAt"] }>(profile && profile.role !== "dealer" ? `serviceIntake/${serviceId}` : null, [serviceId, profile?.role]);
  const fromIntake: ServicePhotoDoc[] = (() => {
    const known = new Set((photos.data ?? []).map((p) => p.url));
    return (intake.data?.photos ?? []).filter((url) => !known.has(url)).map((url, i) => ({
      id: `intake-${i}`,
      serviceId,
      repairId: null,
      laptopId: null,
      serviceCode: "",
      dealerId: null,
      url,
      category: "condition" as const,
      caption: t("photos.atRegistration"),
      uploadedBy: { uid: intake.data?.receivedByUid ?? "", name: intake.data?.receivedBy ?? "—", role: "staff" } as ServicePhotoDoc["uploadedBy"],
      removed: false,
      createdAt: (intake.data?.receivedAt ?? null) as ServicePhotoDoc["createdAt"],
    }));
  })();
  const visible = [...(photos.data ?? []), ...fromIntake].filter((p) => !p.removed && (filter === "all" || p.category === filter));
  const when = (p: ServicePhotoDoc) => (p.createdAt?.toDate ? new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(p.createdAt.toDate()) : "…");

  const remove = async (p: ServicePhotoDoc) => {
    const res = await runCommand("removeServicePhoto", { serviceId, photoId: p.id });
    if (res.ok) {
      toast.success(t("photos.removed"));
      setViewing(null);
    } else toast.error(res.error.message);
  };

  return (
    <Card data-testid="repair-photos">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2"><ImagesIcon className="size-4 text-primary" /> {t("photos.title")} <span className="live-dot" aria-hidden="true" /></CardTitle>
          <CardDescription>{t("photos.hint")}</CardDescription>
        </div>
        {canAdd ? (
          <Button onClick={() => setOpen(true)} className="press-effect" data-testid="add-photos">
            <CameraIcon /> {t("photos.add")}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {(["all", ...PHOTO_CATEGORIES] as const).map((c) => (
            <button key={c} type="button" onClick={() => setFilter(c)} aria-pressed={filter === c} className={`press-effect shrink-0 rounded-full border px-3 py-1 text-xs font-medium ${filter === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>
              {c === "all" ? t("photos.all") : t(`photos.cat.${c}` as TranslationKey)}
            </button>
          ))}
        </div>
        {photos.status === "loading" && !fromIntake.length ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton-shimmer aspect-square rounded-lg bg-muted" />)}</div>
        ) : visible.length === 0 ? (
          <EmptyState size="compact" icon={ImagesIcon} title={t("photos.none")} />
        ) : (
          <ul className="stagger-children grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {visible.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => setViewing(p)} className="group relative block w-full overflow-hidden rounded-lg border border-border bg-muted text-left">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private repair photo served via /api/media */}
                  <img src={p.url} alt={t(`photos.cat.${p.category}` as TranslationKey)} loading="lazy" className="img-zoom-hover aspect-square w-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-1.5 pt-4 pb-1 text-[10px] leading-tight text-white">
                    <span className="block font-semibold">{t(`photos.cat.${p.category}` as TranslationKey)}</span>
                    <span className="block truncate opacity-85">{p.uploadedBy.name} · {when(p)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-w-3xl">
          {viewing ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <Badge tone="info">{t(`photos.cat.${viewing.category}` as TranslationKey)}</Badge>
                  {viewing.repairId ? <Badge tone="outline" className="font-mono">{viewing.repairId}</Badge> : null}
                  {viewing.laptopId ? <Badge tone="outline" className="font-mono">{viewing.laptopId}</Badge> : null}
                </DialogTitle>
                <DialogDescription>{t("photos.by", { name: viewing.uploadedBy.name, when: when(viewing) })}{viewing.caption ? ` · ${viewing.caption}` : ""}</DialogDescription>
              </DialogHeader>
              {/* eslint-disable-next-line @next/next/no-img-element -- private repair photo */}
              <img src={viewing.url} alt="" className="max-h-[70vh] w-full rounded-lg object-contain" />
              {profile && !viewing.id.startsWith("intake-") && (profile.role === "admin" || viewing.uploadedBy.uid === profile.uid) ? (
                <DialogFooter>
                  <Button variant="outline" onClick={() => void remove(viewing)}><Trash2Icon /> {t("common.remove")}</Button>
                </DialogFooter>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {canAdd ? <AddPhotosDialog serviceId={serviceId} open={open} onOpenChange={setOpen} /> : null}
    </Card>
  );
}

function AddPhotosDialog({ serviceId, open, onOpenChange }: { serviceId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const [category, setCategory] = useState<Category>("condition");
  const [caption, setCaption] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [camera, setCamera] = useState<"off" | "starting" | "on" | "denied" | "unavailable">("off");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setCamera((c) => (c === "on" || c === "starting" ? "off" : c));
  }, []);

  const reset = useCallback(() => {
    stopCamera();
    setPending((p) => {
      p.forEach((x) => URL.revokeObjectURL(x.preview));
      return [];
    });
    setCaption("");
    setCamera("off");
  }, [stopCamera]);

  useEffect(() => () => streamRef.current?.getTracks().forEach((tr) => tr.stop()), []);

  const add = (files: File[]) => {
    const room = MAX_PHOTOS - pending.length;
    if (files.length > room) toast.info(t("photos.max", { max: String(MAX_PHOTOS) }));
    setPending((p) => [...p, ...files.slice(0, Math.max(0, room)).map((file) => ({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) }))]);
  };

  // Camera is requested only here, when the person taps "Take photo".
  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera("unavailable");
      return;
    }
    setCamera("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      streamRef.current = stream;
      setCamera("on");
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      });
    } catch (e) {
      const name = (e as { name?: string }).name;
      setCamera(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "unavailable");
    }
  };

  const capture = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, MAX_EDGE / Math.max(v.videoWidth, v.videoHeight));
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => blob && add([new File([blob], `laptop-${Date.now()}.jpg`, { type: "image/jpeg" })]), "image/jpeg", 0.88);
    navigator.vibrate?.(30);
  };

  const save = async () => {
    if (!pending.length) return;
    setSaving(true);
    try {
      setProgress(0);
      // uploadFiles detects the real format (fixes "wrong format" from phone cameras), converts
      // HEIC and optimises large photos before sending.
      const urls = await uploadFiles(pending.map((p) => p.file), `repairs/${serviceId}/photos`, "image", (p) => setProgress(Math.round(p.fraction * 100)));
      const res = await runCommand("addServicePhotos", { serviceId, category, caption: caption.trim() || undefined, urls });
      if (!res.ok) throw new Error(res.error.message);
      toast.success(t("photos.saved", { count: String(urls.length) }));
      reset();
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("photos.failed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("photos.add")}</DialogTitle>
          <DialogDescription>{t("photos.addHint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {PHOTO_CATEGORIES.map((c) => (
              <button key={c} type="button" onClick={() => setCategory(c)} aria-pressed={category === c} className={`press-effect rounded-full border px-3 py-1.5 text-xs font-medium ${category === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>
                {t(`photos.cat.${c}` as TranslationKey)}
              </button>
            ))}
          </div>

          {camera === "on" || camera === "starting" ? (
            <div className="relative overflow-hidden rounded-xl bg-black">
              <video ref={videoRef} playsInline muted className="aspect-video w-full object-cover" aria-label={t("photos.cameraPreview")} />
              {camera === "starting" ? <span className="absolute inset-0 flex items-center justify-center text-white"><Loader2Icon className="size-6 animate-spin" /></span> : null}
              <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-3">
                <Button type="button" size="lg" onClick={capture} disabled={camera !== "on"} className="press-effect h-14 rounded-full px-6 shadow-lg" data-testid="capture-photo">
                  <CameraIcon /> {t("photos.capture")}
                </Button>
                <Button type="button" variant="outline" size="icon" onClick={stopCamera} className="rounded-full bg-white/90" aria-label={t("photos.closeCamera")}><XIcon /></Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button type="button" variant="outline" className="press-effect h-14" onClick={() => void startCamera()} data-testid="open-camera">
                <CameraIcon /> {t("photos.takePhoto")}
              </Button>
              <Button type="button" variant="outline" className="press-effect h-14" onClick={() => fileRef.current?.click()}>
                <ImagePlusIcon /> {t("photos.upload")}
              </Button>
              <input ref={fileRef} type="file" accept="image/*,.heic,.heif" multiple className="sr-only" onChange={(e) => { add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
            </div>
          )}
          {camera === "denied" ? (
            <p className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50 p-2.5 text-xs text-amber-950 dark:bg-amber-400/10 dark:text-amber-100">
              <CameraOffIcon className="mt-0.5 size-4 shrink-0" /> <span>{t("photos.denied")} <button type="button" className="font-semibold underline" onClick={() => void startCamera()}><RefreshCwIcon className="inline size-3" /> {t("pushNotify.checkAgain")}</button></span>
            </p>
          ) : camera === "unavailable" ? (
            <p className="flex items-start gap-2 rounded-lg border border-border bg-muted p-2.5 text-xs"><CameraOffIcon className="mt-0.5 size-4 shrink-0" /> {t("photos.noCamera")}</p>
          ) : null}

          {pending.length ? (
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {pending.map((p) => (
                <li key={p.id} className="animate-card-enter relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local preview (blob URL) */}
                  <img src={p.preview} alt="" className="aspect-square w-full rounded-lg border border-border object-cover" />
                  <button type="button" aria-label={t("common.remove")} onClick={() => setPending((all) => { URL.revokeObjectURL(p.preview); return all.filter((x) => x.id !== p.id); })} className="absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full bg-destructive text-white shadow">
                    <XIcon className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <Input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={t("photos.caption")} maxLength={200} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button onClick={() => void save()} disabled={!pending.length || saving} className="press-effect" data-testid="save-photos">
            {saving ? <Loader2Icon className="animate-spin" /> : null} {saving ? `${t("common.uploading")} ${progress}%` : t("photos.save", { count: String(pending.length) })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
