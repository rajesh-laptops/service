"use client";

import { CameraIcon, EyeIcon, EyeOffIcon, ImagePlusIcon, Loader2Icon, MicIcon, XIcon } from "lucide-react";
import { useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import type { z } from "zod";
import { FormError } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ProblemPicker } from "@/components/app/problem-picker";
import { uploadFiles, validateUpload } from "@/lib/data/uploads";
import { VoiceRecorder } from "@/components/app/voice-recorder";
import { useI18n } from "@/lib/i18n/provider";
import { FIREBASE_WEB_DEFAULTS } from "@/config/firebase-web";
import { clientEnv } from "@/lib/env/client-env";
import { cn } from "@/lib/utils";

export type FieldType = "heading" | "text" | "textarea" | "email" | "phone" | "number" | "money" | "date" | "time" | "select" | "switch" | "checkbox" | "files" | "voice" | "password" | "problems";

export interface FieldDef {
  name: string; // dotted paths build nested objects, e.g. "laptop.brand"
  label: string;
  type: FieldType;
  options?: readonly { value: string; label: string }[];
  description?: ReactNode;
  required?: boolean;
  placeholder?: string;
  /** Storage folder for `files` (must match storage.rules). */
  folder?: string;
  accept?: "image" | "audio";
  maxFiles?: number;
  wide?: boolean;
  min?: string;
  max?: string;
}

type Values = Record<string, unknown>;

function setPath(obj: Values, path: string, value: unknown) {
  const parts = path.split(".");
  let cur = obj;
  parts.slice(0, -1).forEach((p) => {
    cur[p] = (cur[p] as Values) ?? {};
    cur = cur[p] as Values;
  });
  cur[parts.at(-1)!] = value;
}

/** Convert raw form state into the command input shape (money → integer paise, numbers, nesting). */
export function toInput(fields: FieldDef[], values: Values, extra: Values = {}): Values {
  const out: Values = structuredClone(extra);
  for (const f of fields) {
    if (f.type === "heading") continue;
    const raw = values[f.name];
    let v: unknown = raw;
    if (f.type === "money") v = raw === "" || raw === undefined ? undefined : Math.round(Number(raw) * 100);
    else if (f.type === "number") v = raw === "" || raw === undefined ? undefined : Number(raw);
    else if (f.type === "switch" || f.type === "checkbox") v = !!raw;
    else if (f.type === "files" || f.type === "voice" || f.type === "problems") v = (raw as string[] | undefined) ?? [];
    else if (typeof raw === "string") v = raw.trim() === "" ? undefined : raw;
    if (v !== undefined) setPath(out, f.name, v);
  }
  return out;
}

export interface SchemaFormProps {
  fields: FieldDef[];
  schema: z.ZodType;
  initial?: Values;
  /** Values merged into the input that have no visible field (ids, request ids…). */
  extra?: Values;
  submitLabel: string;
  /** Reshape the converted input before validation and submit (e.g. map → array). */
  transform?: (input: Values) => Values;
  /** May return server field errors (`{ field: ["validation.key"] }`) to show inline. */
  onSubmit: (input: Values) => Promise<boolean | void | Record<string, string[]> | undefined>;
  /** Return false to block submission (e.g. a required control outside the form). */
  beforeSubmit?: () => boolean;
  footer?: ReactNode;
  className?: string;
  testId?: string;
  columns?: 1 | 2;
}

/** Thumbnails: full links and /api/media paths as-is; older bare storage paths via the public bucket. */
function mediaSrc(p: string): string {
  if (/^(https:\/\/|http:\/\/|\/|blob:|data:)/.test(p)) return p;
  const bucket = clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || FIREBASE_WEB_DEFAULTS.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  return bucket ? `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(p)}?alt=media` : p;
}

function canLocalPreview(file: File): boolean {
  if (/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type)) return true;
  if (!file.type || file.type === "application/octet-stream") {
    return /\.(jpe?g|png|webp|gif)$/i.test(file.name);
  }
  return false;
}

function UploadedThumb({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="flex aspect-square w-full items-center justify-center rounded-md border border-border bg-muted text-[10px] text-muted-foreground">
        Preview N/A
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- uploaded media URLs, not static assets
    <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="aspect-square w-full rounded-md border border-border bg-muted object-cover" />
  );
}

export function SchemaForm({ fields, schema, initial = {}, extra = {}, submitLabel, transform, onSubmit, beforeSubmit, footer, className, testId, columns = 1 }: SchemaFormProps) {
  const { t, tm } = useI18n();
  const formId = useId();
  const [values, setValues] = useState<Values>(() => Object.fromEntries(fields.map((f) => [f.name, initial[f.name] ?? (f.type === "files" || f.type === "voice" ? [] : f.type === "switch" || f.type === "checkbox" ? false : "")])));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // Synchronous guard: a double click / Enter+click can't start a second save of the same form.
  const inFlight = useRef(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [pending, setPending] = useState<Record<string, string[]>>({});
  const [uploadPct, setUploadPct] = useState(0);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});
  const set = (name: string, v: unknown) => {
    setValues((p) => ({ ...p, [name]: v }));
    setErrors((p) => ({ ...p, [name]: "", _form: "" }));
  };

  const focusField = (fieldKey?: string) => {
    if (!fieldKey) return;
    const el = document.getElementById(`${formId}-${fieldKey}`);
    el?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    el?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (inFlight.current || uploading) return;
    if (beforeSubmit && !beforeSubmit()) return;
    const converted = toInput(fields, values, extra);
    const input = transform ? transform(converted) : converted;
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join(".");
        const field = fields.find((f) => key === f.name || key.startsWith(`${f.name}.`)) ?? fields.find((f) => f.name.endsWith(String(issue.path.at(-1))));
        if (field && !next[field.name]) next[field.name] = issue.message;
      }
      const firstKey = Object.keys(next)[0];
      next._form = firstKey ? "errors.VALIDATION_FAILED" : (parsed.error.issues[0]?.message ?? "validation.required");
      setErrors(next);
      focusField(firstKey);
      return;
    }
    setBusy(true);
    inFlight.current = true;
    try {
      const result = await onSubmit(input);
      if (result && typeof result === "object") {
        const next: Record<string, string> = {};
        for (const [key, msgs] of Object.entries(result)) {
          const msg = msgs?.[0];
          if (!msg) continue;
          const field = fields.find((f) => key === f.name || key.startsWith(`${f.name}.`));
          if (field && !next[field.name]) next[field.name] = msg;
          else if (!next._form) next._form = msg;
        }
        if (Object.keys(next).length) {
          const firstKey = Object.keys(next).find((k) => k !== "_form");
          setErrors(next);
          focusField(firstKey);
        }
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const onFiles = async (f: FieldDef, list: FileList | null) => {
    if (!list?.length || !f.folder) return;
    const files = Array.from(list).slice(0, (f.maxFiles ?? 6) - ((values[f.name] as string[]) ?? []).length);
    const bad = files.map((x) => validateUpload(x, f.accept ?? "image")).find(Boolean);
    if (bad) return setErrors((p) => ({ ...p, [f.name]: bad }));
    // Instant local preview while the photos upload (HEIC can't be previewed by most browsers).
    const previews = f.accept === "audio" ? [] : files.filter(canLocalPreview).map((x) => URL.createObjectURL(x));
    setPending((p) => ({ ...p, [f.name]: previews }));
    setUploading(f.name);
    setUploadPct(0);
    try {
      const paths = await uploadFiles(files, f.folder, f.accept === "audio" ? "audio" : "image", (p) => setUploadPct(Math.round(p.fraction * 100)));
      // Functional update: photos added while another upload finished are never dropped.
      setValues((p) => ({ ...p, [f.name]: [...((p[f.name] as string[]) ?? []), ...paths] }));
      setErrors((p) => ({ ...p, [f.name]: "", _form: "" }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setErrors((p) => ({ ...p, [f.name]: msg.startsWith("validation.") ? msg : msg || "validation.uploadFailed" }));
    } finally {
      setUploading(null);
      setPending((p) => ({ ...p, [f.name]: [] }));
      previews.forEach((u) => URL.revokeObjectURL(u));
    }
  };

  return (
    <form onSubmit={submit} noValidate className={cn("grid gap-4", columns === 2 && "sm:grid-cols-2", className)} data-testid={testId}>
      {fields.map((f) => {
        if (f.type === "heading") {
          return (
            <div key={f.name} className={cn("pt-3 first:pt-0", columns === 2 && "sm:col-span-2")}>
              <h3 className="text-sm font-semibold text-foreground">{f.label}</h3>
              {f.description ? <p className="mt-0.5 text-xs text-muted-foreground">{f.description}</p> : null}
              <div className="mt-2 h-px bg-border" />
            </div>
          );
        }
        const id = `${formId}-${f.name}`;
        const err = tm(errors[f.name] || undefined);
        const common = { id, "aria-invalid": !!err || undefined, "aria-describedby": err ? `${id}-err` : undefined };
        const v = values[f.name];
        const label = (
          <Label htmlFor={id}>
            {f.label}
            {f.required ? <span className="ml-0.5 text-destructive" aria-hidden="true">*</span> : null}
          </Label>
        );
        let control: ReactNode;
        switch (f.type) {
          case "problems":
            control = <ProblemPicker id={id} value={(v as string[] | undefined) ?? []} onChange={(x) => set(f.name, x)} />;
            break;
          case "textarea":
            control = <Textarea {...common} rows={4} value={v as string} placeholder={f.placeholder} onChange={(e) => set(f.name, e.target.value)} />;
            break;
          case "select": {
            const selectedOption = f.options?.find((o) => o.value === (v as string));
            control = (
              <Select value={(v as string) || undefined} onValueChange={(x) => set(f.name, x)}>
                <SelectTrigger {...common}>
                  <SelectValue placeholder={f.placeholder ?? t("common.selectOption")}>
                    {selectedOption?.label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {f.options?.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            );
            break;
          }
          case "switch":
            return (
              <div key={f.name} className={cn("flex items-center justify-between gap-4 rounded-lg border border-border p-3", f.wide && "sm:col-span-2")}>
                <div>
                  {label}
                  {f.description ? <p className="mt-1 text-xs text-muted-foreground">{f.description}</p> : null}
                </div>
                <Switch id={id} checked={!!v} onCheckedChange={(x) => set(f.name, x)} />
              </div>
            );
          case "checkbox":
            return (
              <div key={f.name} className={cn("grid gap-1", f.wide && "sm:col-span-2")}>
                <div className="flex items-start gap-2.5">
                  <Checkbox id={id} checked={!!v} onCheckedChange={(x) => set(f.name, x === true)} aria-invalid={!!err || undefined} className="mt-0.5" />
                  <Label htmlFor={id} className="leading-snug font-normal">
                    {f.label}
                  </Label>
                </div>
                {err ? <FormError id={`${id}-err`} message={err} /> : null}
              </div>
            );
          case "files": {
            const list = (v as string[]) ?? [];
            const isAudio = f.accept === "audio";
            const busyHere = uploading === f.name;
            const full = list.length >= (f.maxFiles ?? 6);
            const pick = (e: ChangeEvent<HTMLInputElement>) => {
              const files = e.target.files;
              void onFiles(f, files);
              e.target.value = ""; // allow taking/choosing the same photo again
            };
            const tile = "flex min-h-[72px] flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-input bg-muted/40 px-3 py-3 text-sm text-muted-foreground transition-[color,background-color,border-color] duration-150 hover:border-primary/50 hover:bg-primary-soft/40 hover:text-foreground";
            control = (
              <div className="space-y-2">
                {isAudio ? (
                  <>
                    <label htmlFor={id} className={cn(tile, busyHere && "pointer-events-none opacity-60")}>
                      {busyHere ? <Loader2Icon className="size-4 animate-spin" /> : <MicIcon className="size-4" />}
                      {busyHere ? `${t("common.uploading")} ${uploadPct}%` : t("common.addAudio")}
                    </label>
                    <input id={id} type="file" className="sr-only" accept="audio/*" onChange={pick} />
                  </>
                ) : busyHere ? (
                  <div className={cn(tile, "pointer-events-none")} role="status">
                    <Loader2Icon className="size-4 animate-spin" />
                    {`${t("common.uploading")} ${uploadPct}%`}
                  </div>
                ) : (
                  <div className={cn("flex gap-2", full && "pointer-events-none opacity-50")}>
                    {/* Opens the phone's rear camera directly; on desktop it falls back to a file picker. */}
                    <label htmlFor={`${id}-camera`} className={cn(tile, "border-primary/40 text-foreground")} data-testid={`${f.name}-camera`}>
                      <CameraIcon className="size-5 text-primary" />
                      <span className="font-medium">{t("common.takePhoto")}</span>
                    </label>
                    <input id={`${id}-camera`} type="file" className="sr-only" accept="image/*" capture="environment" disabled={full} onChange={pick} />
                    <label htmlFor={id} className={tile}>
                      <ImagePlusIcon className="size-5" />
                      <span>{t("common.choosePhotos")}</span>
                    </label>
                    <input id={id} type="file" className="sr-only" multiple accept="image/*,.heic,.heif" disabled={full} onChange={pick} />
                  </div>
                )}
                {list.length || (pending[f.name]?.length ?? 0) ? (
                  isAudio ? (
                    <ul className="flex flex-wrap gap-2">
                      {list.map((p) => (
                        <li key={p} className="flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs">
                          <span className="max-w-[160px] truncate">{p.split("/").pop()}</span>
                          <button type="button" aria-label={t("common.remove")} onClick={() => set(f.name, list.filter((x) => x !== p))} className="rounded p-0.5 hover:bg-accent">
                            <XIcon className="size-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6" data-testid={`${f.name}-list`}>
                      {(pending[f.name] ?? []).map((u) => (
                        <li key={u} className="relative" data-testid={`${f.name}-pending`}>
                          {/* eslint-disable-next-line @next/next/no-img-element -- local preview of a photo being uploaded */}
                          <img src={u} alt="" className="aspect-square w-full rounded-md border border-border object-cover opacity-60" />
                          <span className="absolute inset-0 flex items-center justify-center"><Loader2Icon className="size-5 animate-spin text-primary" /></span>
                        </li>
                      ))}
                      {list.map((p) => (
                        <li key={p} className="relative">
                          <UploadedThumb src={mediaSrc(p)} />
                          <button type="button" aria-label={t("common.remove")} onClick={() => set(f.name, list.filter((x) => x !== p))} className="absolute -top-1.5 -right-1.5 rounded-full bg-background p-0.5 shadow ring-1 ring-border hover:bg-accent">
                            <XIcon className="size-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )
                ) : null}
                {!isAudio ? <p className="text-xs text-muted-foreground">{t("common.photoCount", { count: list.length, max: f.maxFiles ?? 6 })}</p> : null}
              </div>
            );
            break;
          }
          case "voice": {
            const list = (v as string[]) ?? [];
            control = list.length ? (
              <div className="space-y-2">
                <audio controls src={list[0]} className="h-10 w-full" aria-label={t("voice.player")} />
                <Button type="button" size="sm" variant="ghost" onClick={() => set(f.name, [])}>
                  <XIcon /> {t("common.remove")}
                </Button>
              </div>
            ) : (
              <VoiceRecorder folder={`${(f.folder ?? "uploads").replace(/\/+$/, "")}/voice`} onSaved={(url) => set(f.name, [url])} />
            );
            break;
          }
          case "phone":
            control = (
              <div className="flex">
                <span className="flex h-9 items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">+91</span>
                <Input {...common} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} className="rounded-l-none" value={(v as string).replace(/^\+91/, "")} placeholder="98765 43210" onChange={(e) => set(f.name, e.target.value.replace(/[^\d]/g, "").slice(0, 10))} />
              </div>
            );
            break;
          case "money":
            control = (
              <div className="flex">
                <span className="flex h-9 items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">₹</span>
                <Input {...common} type="number" inputMode="decimal" min="0" step="0.01" className="rounded-l-none" value={v as string} placeholder="0.00" onChange={(e) => set(f.name, e.target.value)} />
              </div>
            );
            break;
          case "password": {
            const revealed = !!revealedPasswords[f.name];
            control = (
              <div className="relative">
                <Input
                  {...common}
                  type={revealed ? "text" : "password"}
                  value={v as string}
                  placeholder={f.placeholder}
                  autoComplete="new-password"
                  className="pr-11"
                  onChange={(e) => set(f.name, e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setRevealedPasswords((p) => ({ ...p, [f.name]: !p[f.name] }))}
                  aria-label={t(revealed ? "auth.hidePassword" : "auth.showPassword")}
                  aria-pressed={revealed}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {revealed ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
                </button>
              </div>
            );
            break;
          }
          default:
            control = <Input {...common} type={f.type} value={v as string} min={f.min} max={f.max} placeholder={f.placeholder} onChange={(e) => set(f.name, e.target.value)} />;
        }
        return (
          <div key={f.name} className={cn("grid content-start gap-1.5", f.wide && "sm:col-span-2")}>
            {label}
            {control}
            {f.description && !err ? <p className="text-xs text-muted-foreground">{f.description}</p> : null}
            {err ? <FormError id={`${id}-err`} message={err} /> : null}
          </div>
        );
      })}
      {errors._form ? <FormError message={tm(errors._form) ?? errors._form} className={cn(columns === 2 && "sm:col-span-2")} /> : null}
      <div className={cn("flex flex-wrap items-center justify-end gap-2 pt-1", columns === 2 && "sm:col-span-2")}>
        {footer}
        <Button type="submit" disabled={busy || !!uploading} data-testid={testId ? `${testId}-submit` : "form-submit"}>
          {busy ? <Loader2Icon className="animate-spin" /> : null}
          {busy ? t("common.saving") : submitLabel}
        </Button>
      </div>
    </form>
  );
}
