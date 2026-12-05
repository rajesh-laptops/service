"use client";

import { CameraIcon, CheckCircle2Icon, Loader2Icon, RotateCcwIcon, ScanFaceIcon, ShieldAlertIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/features/auth/auth-provider";
import { useCommand } from "@/hooks/use-command";
import { uploadFiles } from "@/lib/data/uploads";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { toBusinessDateKey } from "@/lib/utils/format";

/*
 * Attendance selfie with an on-device blink (liveness) check.
 * - Blink detection only shows a live person is in front of the camera; it is NOT identity proof.
 *   Identity comes from the signed-in staff account. No face recognition, no biometric template:
 *   video frames are analysed in the browser and only the single check-in photo is uploaded.
 * - MediaPipe Face Landmarker (eye-blink blendshapes) is loaded on demand. If it cannot load, staff can
 *   still take a selfie (recorded as "photo" only). If the camera is unavailable, check-in without a
 *   photo is allowed but flagged for admin review.
 */

const MEDIAPIPE_VERSION = "0.10.35";
const WASM_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const CLOSED = 0.5;
const OPEN = 0.25;

type Phase = "starting" | "loading" | "blink" | "captured" | "noCamera" | "submitting";

interface Landmarker {
  detectForVideo(video: HTMLVideoElement, ts: number): { faceBlendshapes?: { categories: { categoryName: string; score: number }[] }[] };
  close(): void;
}

async function loadLandmarker(): Promise<Landmarker> {
  const vision = await import("@mediapipe/tasks-vision");
  const fileset = await vision.FilesetResolver.forVisionTasks(WASM_BASE);
  return (await vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
    runningMode: "VIDEO",
    numFaces: 2,
    outputFaceBlendshapes: true,
  })) as unknown as Landmarker;
}

export function AttendanceCheckInDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const { run } = useCommand("checkIn", { success: t("attendance.checkedIn") });
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<Landmarker | null>(null);
  const rafRef = useRef<number>(0);
  const eyesClosedRef = useRef(false);
  const [phase, setPhase] = useState<Phase>("starting");
  const [hint, setHint] = useState<string | null>(null);
  const [blinkOk, setBlinkOk] = useState(false);
  const [blinkUnavailable, setBlinkUnavailable] = useState(false);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    landmarkerRef.current?.close();
    landmarkerRef.current = null;
  }, []);

  const capture = useCallback((verified: boolean) => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 720 / v.videoWidth);
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1); // mirror like the preview
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      setPhoto({ blob, url: URL.createObjectURL(blob) });
      setBlinkOk(verified);
      setPhase("captured");
      stop();
    }, "image/jpeg", 0.85);
  }, [stop]);

  const start = useCallback(async () => {
    setPhase("starting");
    setPhoto(null);
    setBlinkOk(false);
    setBlinkUnavailable(false);
    setHint(null);
    eyesClosedRef.current = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setPhase("noCamera");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 720 } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    } catch {
      setPhase("noCamera");
      return;
    }
    setPhase("loading");
    try {
      const lm = await Promise.race([
        loadLandmarker(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 20_000)),
      ]);
      if (!streamRef.current) {
        lm.close();
        return;
      }
      landmarkerRef.current = lm;
      setPhase("blink");
      const loop = () => {
        const v = videoRef.current;
        const lm = landmarkerRef.current;
        if (!v || !lm) return;
        if (v.readyState >= 2) {
          const res = lm.detectForVideo(v, performance.now());
          const faces = res.faceBlendshapes ?? [];
          if (faces.length === 0) setHint("attendance.camera.noFace");
          else if (faces.length > 1) setHint("attendance.camera.oneFace");
          else {
            setHint("attendance.camera.blinkNow");
            const cats = faces[0]!.categories;
            const score = (name: string) => cats.find((c) => c.categoryName === name)?.score ?? 0;
            const blink = Math.min(score("eyeBlinkLeft"), score("eyeBlinkRight"));
            if (blink > CLOSED) eyesClosedRef.current = true;
            else if (eyesClosedRef.current && blink < OPEN) {
              // Full close → open cycle observed: take the photo with eyes open.
              eyesClosedRef.current = false;
              capture(true);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch {
      // Blink check could not load (network/device): allow a plain selfie, recorded as such.
      setBlinkUnavailable(true);
      setPhase("blink");
    }
  }, [capture]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => void start(), 0);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [open, start, stop]);

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url);
  }, [photo]);

  const submit = async (withPhoto: boolean) => {
    if (!profile) return;
    setPhase("submitting");
    try {
      let photoUrl: string | undefined;
      if (withPhoto && photo) {
        const date = toBusinessDateKey(new Date());
        const file = new File([photo.blob], `checkin-${date}.jpg`, { type: "image/jpeg" });
        [photoUrl] = await uploadFiles([file], `attendance/${profile.uid}/${date}`, "image");
      }
      const res = await run(photoUrl ? { photoUrl, blinkVerified: blinkOk } : {});
      if (res.ok) onOpenChange(false);
      else setPhase(photo ? "captured" : "noCamera");
    } catch {
      setPhase(photo ? "captured" : "noCamera");
      setHint("attendance.camera.uploadFailed");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) stop(); onOpenChange(v); }}>
      <DialogContent className="max-w-md">
        <DialogTitle className="flex items-center gap-2"><ScanFaceIcon className="size-5 text-primary" /> {t("attendance.camera.title")}</DialogTitle>
        <DialogDescription>{t("attendance.camera.description")}</DialogDescription>

        <div className="relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-2xl border border-border bg-navy/90">
          {phase === "captured" || (phase === "submitting" && photo) ? (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
            <img src={photo?.url} alt={t("attendance.camera.preview")} className="size-full object-cover" />
          ) : phase === "noCamera" ? (
            <div className="flex size-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-white/85">
              <ShieldAlertIcon className="size-8 text-brand-accent" aria-hidden="true" />
              {t("attendance.camera.noCamera")}
            </div>
          ) : (
            <>
              <video ref={videoRef} playsInline muted className="size-full -scale-x-100 object-cover" aria-label={t("attendance.camera.preview")} />
              <div aria-hidden="true" className="pointer-events-none absolute inset-[12%] rounded-[40%] border-2 border-dashed border-white/70" />
              {phase === "blink" && !blinkUnavailable ? <div aria-hidden="true" className="animate-scan-line pointer-events-none absolute inset-x-[14%] h-0.5 rounded-full bg-primary shadow-[0_0_14px_2px_rgb(8_117_225/0.7)]" /> : null}
            </>
          )}
          {blinkOk && phase === "captured" ? (
            <span className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-success px-2.5 py-1 text-xs font-semibold text-white shadow"><CheckCircle2Icon className="size-3.5" /> {t("attendance.camera.liveVerified")}</span>
          ) : null}
        </div>

        <p className="min-h-5 text-center text-sm text-muted-foreground" aria-live="polite" data-testid="attendance-camera-status">
          {phase === "starting" ? t("attendance.camera.starting")
            : phase === "loading" ? t("attendance.camera.loading")
            : phase === "blink" && blinkUnavailable ? t("attendance.camera.blinkUnavailable")
            : phase === "blink" ? t((hint ?? "attendance.camera.blinkNow") as never)
            : phase === "captured" ? (blinkOk ? t("attendance.camera.readyVerified") : t("attendance.camera.readyPhotoOnly"))
            : phase === "submitting" ? t("attendance.camera.submitting")
            : hint ? t(hint as never) : null}
        </p>

        <div className="flex flex-wrap justify-center gap-2">
          {phase === "blink" && blinkUnavailable ? (
            <Button onClick={() => capture(false)} data-testid="attendance-capture"><CameraIcon /> {t("attendance.camera.capture")}</Button>
          ) : null}
          {phase === "captured" ? (
            <>
              <Button variant="outline" onClick={() => void start()}><RotateCcwIcon /> {t("attendance.camera.retake")}</Button>
              <Button onClick={() => void submit(true)} data-testid="attendance-submit"><CheckCircle2Icon /> {t("attendance.checkInNow")}</Button>
            </>
          ) : null}
          {phase === "noCamera" ? (
            <>
              <Button variant="outline" onClick={() => void start()}><RotateCcwIcon /> {t("attendance.camera.tryAgain")}</Button>
              <Button onClick={() => void submit(false)} data-testid="attendance-no-photo">{t("attendance.camera.withoutPhoto")}</Button>
            </>
          ) : null}
          {phase === "submitting" ? <Button disabled><Loader2Icon className="animate-spin" /> {t("attendance.camera.submitting")}</Button> : null}
        </div>
        {phase === "noCamera" ? <p className={cn("text-center text-xs text-muted-foreground")}>{t("attendance.camera.withoutPhotoNote")}</p> : null}
      </DialogContent>
    </Dialog>
  );
}
