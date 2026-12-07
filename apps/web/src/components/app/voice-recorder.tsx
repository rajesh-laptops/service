"use client";

import { Loader2Icon, MicIcon, RotateCcwIcon, Share2Icon, SquareIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { uploadFiles } from "@/lib/data/uploads";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

const MAX_SECONDS = 5 * 60;
/** Preferred formats, best first. The base type (without codecs) is what the upload route checks. */
const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];

type State = "idle" | "requesting" | "recording" | "recorded" | "saving";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** False on customer pages, where the site's Permissions-Policy disables the microphone. */
function microphoneAllowedHere(): boolean {
  const policy = (document as Document & { featurePolicy?: { allowsFeature: (f: string) => boolean } }).featurePolicy;
  if (policy?.allowsFeature) return policy.allowsFeature("microphone");
  // Browsers without the Feature Policy API: only the signed-in work areas record voice.
  return /^\/(admin|staff|dealer)(\/|$)/.test(window.location.pathname);
}

export function isRecordingSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.MediaRecorder !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    microphoneAllowedHere()
  );
}

/**
 * In-app voice recording: start, stop, listen back, then save. The saved file is uploaded through
 * /api/uploads into `folder` (which should end in /voice) and its HTTPS URL is passed to onSaved.
 * Handles blocked microphones, unsupported browsers and recording failures with clear messages.
 */
export function VoiceRecorder({ folder, onSaved, disabled, saveLabel }: { folder: string; onSaved: (url: string) => Promise<void> | void; disabled?: boolean; saveLabel?: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<State>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [supported] = useState(isRecordingSupported);

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  useEffect(
    () => () => {
      stopTracks();
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    },
    [],
  );
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const start = async () => {
    setError(null);
    setSavedUrl(null);
    if (!supported) {
      setError(t("voice.unsupported"));
      return;
    }
    setState("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streamRef.current = stream;
      const mimeType = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
      recorder.onerror = () => {
        stopTracks();
        setState("idle");
        setError(t("voice.failed"));
      };
      recorder.onstop = () => {
        stopTracks();
        const type = (recorder.mimeType || mimeType || "audio/webm").split(";")[0]!;
        const out = new Blob(chunksRef.current, { type });
        if (!out.size) {
          setState("idle");
          setError(t("voice.failed"));
          return;
        }
        setBlob(out);
        setPreviewUrl(URL.createObjectURL(out));
        setState("recorded");
      };
      recorderRef.current = recorder;
      recorder.start(1000);
      setSeconds(0);
      setState("recording");
      const startedAt = Date.now();
      timerRef.current = setInterval(() => {
        const s = Math.floor((Date.now() - startedAt) / 1000);
        setSeconds(s);
        if (s >= MAX_SECONDS && recorder.state === "recording") recorder.stop();
      }, 250);
    } catch (e) {
      stopTracks();
      setState("idle");
      const name = (e as { name?: string })?.name;
      setError(name === "NotAllowedError" || name === "SecurityError" ? t("voice.denied") : name === "NotFoundError" || name === "NotSupportedError" ? t("voice.unsupported") : t("voice.failed"));
    }
  };

  const stop = () => recorderRef.current?.state === "recording" && recorderRef.current.stop();

  const reset = () => {
    setBlob(null);
    setPreviewUrl(null);
    setSeconds(0);
    setSavedUrl(null);
    setState("idle");
  };

  const save = async () => {
    if (!blob) return;
    setState("saving");
    setError(null);
    try {
      const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
      const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: blob.type });
      const [url] = await uploadFiles([file], folder, "audio");
      if (!url) throw new Error(t("voice.failed"));
      await onSaved(url);
      setSavedUrl(url);
      setState("recorded");
    } catch (e) {
      setState("recorded");
      setError(e instanceof Error ? e.message : t("voice.failed"));
    }
  };

  const share = async () => {
    if (!blob) return;
    const file = new File([blob], `voice-note.${blob.type.includes("mp4") ? "m4a" : "webm"}`, { type: blob.type });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: t("voice.title") });
        return;
      }
      if (savedUrl && navigator.share) {
        await navigator.share({ url: savedUrl, title: t("voice.title") });
        return;
      }
      if (savedUrl) {
        await navigator.clipboard.writeText(savedUrl);
        toast.success(t("voice.linkCopied"));
      }
    } catch {
      // The person cancelled the share sheet: nothing to do.
    }
  };

  const canShare = !!blob && (typeof navigator !== "undefined" && (!!navigator.share || !!savedUrl));

  return (
    <div className="space-y-3" data-testid="voice-recorder">
      {state === "idle" || state === "requesting" ? (
        <Button type="button" variant="outline" disabled={disabled || state === "requesting"} onClick={() => void start()}>
          {state === "requesting" ? <Loader2Icon className="animate-spin" /> : <MicIcon />} {t("voice.start")}
        </Button>
      ) : null}
      {state === "recording" ? (
        <div className="flex items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2" role="status" aria-live="polite">
          <span className="size-2.5 animate-pulse rounded-full bg-destructive motion-reduce:animate-none" aria-hidden />
          <span className="flex-1 text-sm font-medium tabular-nums">{t("voice.recording", { time: clock(seconds) })}</span>
          <Button type="button" size="sm" variant="destructive" onClick={stop}>
            <SquareIcon /> {t("voice.stop")}
          </Button>
        </div>
      ) : null}
      {(state === "recorded" || state === "saving") && previewUrl ? (
        <div className="space-y-2 rounded-lg border border-border p-3">
          <audio controls src={previewUrl} className="h-10 w-full" aria-label={t("voice.player")} />
          <p className="text-xs text-muted-foreground">{t("voice.length", { time: clock(seconds) })}</p>
          <div className="flex flex-wrap gap-2">
            {!savedUrl ? (
              <Button type="button" size="sm" disabled={state === "saving" || disabled} onClick={() => void save()} data-testid="voice-save">
                {state === "saving" ? <Loader2Icon className="animate-spin" /> : null} {state === "saving" ? t("voice.saving") : (saveLabel ?? t("voice.save"))}
              </Button>
            ) : null}
            <Button type="button" size="sm" variant="ghost" disabled={state === "saving"} onClick={reset}>
              <RotateCcwIcon /> {t("voice.again")}
            </Button>
            {canShare ? (
              <Button type="button" size="sm" variant="outline" disabled={state === "saving"} onClick={() => void share()}>
                <Share2Icon /> {t("voice.share")}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      <p className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")} role={error ? "alert" : undefined}>
        {error ?? t("voice.limit", { minutes: MAX_SECONDS / 60 })}
      </p>
    </div>
  );
}
