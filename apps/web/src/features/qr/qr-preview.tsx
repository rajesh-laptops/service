"use client";

import type { QrStyle } from "@lsc/validation";
import { CheckCircle2Icon, Loader2Icon, ScanLineIcon, TriangleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { renderQrCanvas, verifyScannable } from "./render";

export type ScanState = "idle" | "checking" | "ok" | "fail";

/**
 * Live QR preview. Re-renders (debounced) whenever the content or style changes and then decodes
 * the result to confirm it still scans.
 */
export function QrPreview({ payload, style, size = 720, className, onScan, showStatus = true, alt = "QR code" }: { payload: string | null; style: QrStyle; size?: number; className?: string; onScan?: (s: ScanState) => void; showStatus?: boolean; alt?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanState>("idle");
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const key = payload ? `${payload}::${JSON.stringify(style)}` : null;

  useEffect(() => {
    if (!key || !payload) return;
    const id = ++seq.current;
    const timer = setTimeout(() => {
      setScan("checking");
      onScan?.("checking");
      void renderQrCanvas(payload, style, size)
        .then(async (canvas) => {
          if (id !== seq.current) return;
          setSrc(canvas.toDataURL("image/png"));
          setError(null);
          const ok = await verifyScannable(canvas, payload);
          if (id !== seq.current) return;
          setScan(ok ? "ok" : "fail");
          onScan?.(ok ? "ok" : "fail");
        })
        .catch((e: unknown) => {
          if (id !== seq.current) return;
          setError(e instanceof Error ? e.message : "Could not draw the QR code");
          setScan("fail");
          onScan?.("fail");
        });
    }, 160);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key captures payload + style
  }, [key, size]);

  return (
    <div className={cn("relative", className)}>
      <div className={cn("relative mx-auto flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl", style.transparent ? "bg-[repeating-conic-gradient(#e5e7eb_0%_25%,#fff_0%_50%)] bg-[length:20px_20px]" : "bg-muted/40")}>
        {payload && src ? (
          // eslint-disable-next-line @next/next/no-img-element -- generated data URL
          <img src={src} alt={alt} className="size-full object-contain transition-opacity duration-200" style={{ opacity: scan === "checking" ? 0.85 : 1 }} data-testid="qr-preview-img" />
        ) : (
          <div className="flex flex-col items-center gap-2 p-6 text-center text-sm text-muted-foreground">
            <ScanLineIcon className="size-8" />
            {payload ? <Loader2Icon className="size-5 animate-spin" /> : "Fill in the content to see your QR code"}
          </div>
        )}
      </div>
      {showStatus && payload ? (
        <p className={cn("mt-3 flex items-center justify-center gap-1.5 text-sm font-medium", scan === "ok" ? "text-success" : scan === "fail" ? "text-destructive" : "text-muted-foreground")} role="status" data-testid="qr-scan-status">
          {scan === "checking" || scan === "idle" ? <><Loader2Icon className="size-4 animate-spin" /> Checking it scans…</> : scan === "ok" ? <><CheckCircle2Icon className="size-4" /> Scannable — tested</> : <><TriangleAlertIcon className="size-4" /> {error ?? "Doesn't scan reliably — increase contrast, shrink the logo or use a plainer style"}</>}
        </p>
      ) : null}
    </div>
  );
}
