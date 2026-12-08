"use client";

import { saveDigitalProfileSchema } from "@lsc/validation";
import { CameraIcon, ExternalLinkIcon, ImageIcon, Loader2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PortalPage } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/features/auth/auth-provider";
import { runCommand } from "@/lib/api/client";
import { uploadFiles } from "@/lib/data/uploads";
import { useI18n } from "@/lib/i18n/provider";
import { DigitalProfileCard, mobile10 } from "./digital-profile-card";
import { profileUrl } from "./profile-url";

type Form = {
  username: string;
  displayName: string;
  designation: string;
  company: string;
  about: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  photoUrl: string | null;
  coverUrl: string | null;
  showPhone: boolean;
  showWhatsapp: boolean;
  showEmail: boolean;
  published: boolean;
};

/** Admin / staff / dealer: create and manage your shareable digital profile (laptoprefix.in/<username>). */
export function DigitalProfileEditor() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"photoUrl" | "coverUrl" | null>(null);
  const [pct, setPct] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!profile) return;
    void runCommand<{ username: string | null; profile: Partial<Form> | null; suggestion: string }>("getMyDigitalProfile").then((res) => {
      if (!res.ok) {
        setLoadError(res.error.message);
        return;
      }
      setLoadError(null);
      const p = res.data.profile ?? {};
      setSaved(res.data.username);
      setForm({
        username: p.username ?? res.data.username ?? res.data.suggestion,
        displayName: p.displayName ?? profile.displayName ?? "",
        designation: p.designation ?? (profile.role === "admin" ? "Owner" : profile.role === "dealer" ? "Dealer" : "Laptop Technician"),
        company: p.company ?? "Rajesh Laptop Repairs, Karimnagar",
        about: p.about ?? "",
        phone: mobile10(p.phone) ?? p.phone ?? "",
        whatsapp: mobile10(p.whatsapp) ?? p.whatsapp ?? "",
        email: p.email ?? profile.email ?? "",
        website: p.website ?? "",
        photoUrl: p.photoUrl ?? null,
        coverUrl: p.coverUrl ?? null,
        showPhone: p.showPhone ?? true,
        showWhatsapp: p.showWhatsapp ?? true,
        showEmail: p.showEmail ?? true,
        published: p.published ?? true,
      });
    });
  }, [profile, attempt]);

  if (loadError && !form) {
    return (
      <PortalPage title={t("dprofile.title")} description={t("dprofile.hint")}>
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center text-sm" role="alert">
          <p className="text-destructive">{loadError}</p>
          <Button className="mt-3" variant="outline" onClick={() => { setLoadError(null); setAttempt((n) => n + 1); }}>{t("common.retry")}</Button>
        </div>
      </PortalPage>
    );
  }

  if (!form || !profile) {
    return (
      <PortalPage title={t("dprofile.title")} description={t("dprofile.hint")}>
        <div className="skeleton-shimmer h-96 rounded-2xl bg-muted" />
      </PortalPage>
    );
  }

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm({ ...form, [k]: v });
    setErrors((e) => ({ ...e, [k]: "" }));
  };

  const upload = async (file: File | undefined, field: "photoUrl" | "coverUrl" = "photoUrl") => {
    if (!file) return;
    setUploading(field);
    setPct(0);
    try {
      const [url] = await uploadFiles([file], `profiles/${profile.uid}`, "image", (p) => setPct(Math.round(p.fraction * 100)));
      if (!url) throw new Error(t("photos.failed"));
      setForm((f) => (f ? { ...f, [field]: url } : f));
      toast.success(t("dprofile.photoReady"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("photos.failed"));
    } finally {
      setUploading(null);
    }
  };

  const save = async () => {
    const parsed = saveDigitalProfileSchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setErrors(next);
      return;
    }
    setSaving(true);
    const res = await runCommand<{ username: string }>("saveDigitalProfile", parsed.data);
    setSaving(false);
    if (!res.ok) {
      const fe = res.error.fieldErrors ?? {};
      setErrors(Object.fromEntries(Object.entries(fe).map(([k, v]) => [k, v?.[0] ?? ""])));
      return toast.error(res.error.message);
    }
    setSaved(res.data.username);
    toast.success(t("dprofile.saved"));
  };

  const preview = {
    username: form.username || "username",
    displayName: form.displayName || profile.displayName || "",
    designation: form.designation || null,
    company: form.company || null,
    about: form.about || null,
    photoUrl: form.photoUrl,
    coverUrl: form.coverUrl,
    phone: form.showPhone && form.phone ? form.phone : null,
    whatsapp: form.showWhatsapp && form.whatsapp ? form.whatsapp : null,
    email: form.showEmail && form.email ? form.email : null,
    website: form.website || null,
  };
  const labels = { call: t("dprofile.call"), whatsapp: t("dprofile.whatsapp"), email: t("dprofile.email"), website: t("dprofile.website"), save: t("dprofile.saveContact"), share: t("dprofile.share"), copy: t("dprofile.copy"), copied: t("dprofile.copied"), qr: t("dprofile.qr"), downloadQr: t("dprofile.downloadQr") };
  const field = (k: keyof Form, label: string, input: React.ReactNode) => (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {input}
      {errors[k] ? <span className="text-xs text-destructive">{errors[k]}</span> : null}
    </label>
  );

  return (
    <PortalPage
      title={t("dprofile.title")}
      description={t("dprofile.hint")}
      actions={saved ? <Button asChild variant="outline"><a href={profileUrl(saved)} target="_blank" rel="noreferrer"><ExternalLinkIcon /> {t("dprofile.open")}</a></Button> : null}
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_minmax(0,420px)]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>{t("dprofile.details")}</CardTitle>
              <CardDescription>{t("dprofile.privacy")}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("dprofile.cover")}</p>
              <div className="relative h-28 overflow-hidden rounded-xl bg-[radial-gradient(120%_140%_at_0%_0%,#0b2e83_0%,#1d4ed8_55%,#f47721_130%)]">
                {form.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- cover preview
                  <img src={form.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
                ) : null}
                <div className="absolute right-2 bottom-2 flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => coverRef.current?.click()} disabled={!!uploading} data-testid="profile-cover-btn">
                    {uploading === "coverUrl" ? <><Loader2Icon className="animate-spin" /> {pct}%</> : <><ImageIcon /> {form.coverUrl ? t("dprofile.changeCover") : t("dprofile.addCover")}</>}
                  </Button>
                  {form.coverUrl ? <Button size="sm" variant="secondary" onClick={() => set("coverUrl", null)}>{t("common.remove")}</Button> : null}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t("dprofile.coverHint")}</p>
              <input ref={coverRef} type="file" accept="image/*,.heic,.heif" className="sr-only" onChange={(e) => { void upload(e.target.files?.[0], "coverUrl"); e.target.value = ""; }} />
            </div>
            <div className="flex items-center gap-4">
              {form.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- profile photo preview
                <img src={form.photoUrl} alt="" className="size-20 rounded-full object-cover ring-2 ring-border" />
              ) : (
                <div className="flex size-20 items-center justify-center rounded-full bg-muted text-muted-foreground"><CameraIcon /></div>
              )}
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={!!uploading} className="press-effect" data-testid="profile-photo-btn">
                  {uploading === "photoUrl" ? <><Loader2Icon className="animate-spin" /> {pct}%</> : <><CameraIcon /> {t("dprofile.photo")}</>}
                </Button>
                {form.photoUrl ? <Button variant="ghost" onClick={() => set("photoUrl", null)}>{t("common.remove")}</Button> : null}
              </div>
              <input ref={fileRef} type="file" accept="image/*,.heic,.heif" className="sr-only" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
            {field("username", t("dprofile.username"), (
              <div className="flex items-center rounded-md border border-input bg-background focus-within:ring-2 focus-within:ring-ring">
                <span className="pl-3 text-sm text-muted-foreground">laptoprefix.in/</span>
                <Input value={form.username} onChange={(e) => set("username", e.target.value.toLowerCase().replace(/\s+/g, "-"))} className="border-0 pl-0.5 shadow-none focus-visible:ring-0" maxLength={30} data-testid="profile-username" />
              </div>
            ))}
            <div className="grid gap-4 sm:grid-cols-2">
              {field("displayName", t("dprofile.name"), <Input value={form.displayName} onChange={(e) => set("displayName", e.target.value)} maxLength={80} />)}
              {field("designation", t("dprofile.designation"), <Input value={form.designation} onChange={(e) => set("designation", e.target.value)} maxLength={80} />)}
              {field("company", t("dprofile.company"), <Input value={form.company} onChange={(e) => set("company", e.target.value)} maxLength={100} />)}
              {field("website", t("dprofile.websiteUrl"), <Input type="url" value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="https://" />)}
            </div>
            {field("about", t("dprofile.about"), <Textarea value={form.about} onChange={(e) => set("about", e.target.value)} maxLength={400} rows={3} />)}
            <div className="grid gap-4 sm:grid-cols-3">
              {(["phone", "whatsapp", "email"] as const).map((k) => {
                const showKey = (k === "phone" ? "showPhone" : k === "whatsapp" ? "showWhatsapp" : "showEmail") as "showPhone" | "showWhatsapp" | "showEmail";
                return (
                  <div key={k} className="space-y-1.5">
                    {field(k, t(`dprofile.${k}Label`), <Input type={k === "email" ? "email" : "tel"} inputMode={k === "email" ? "email" : "numeric"} value={form[k]} onChange={(e) => set(k, k === "email" ? e.target.value : e.target.value.replace(/\D/g, "").slice(-10))} placeholder={k === "email" ? "name@gmail.com" : "98765 43210"} />)}
                    <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={form[showKey]} onCheckedChange={(v) => set(showKey, v)} /> {t("dprofile.showPublic")}</label>
                  </div>
                );
              })}
            </div>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3 text-sm">
              <span><span className="block font-medium">{t("dprofile.publish")}</span><span className="text-xs text-muted-foreground">{t("dprofile.publishHint")}</span></span>
              <Switch checked={form.published} onCheckedChange={(v) => set("published", v)} />
            </label>
            <div className="flex justify-end">
              <Button onClick={() => void save()} disabled={saving || !!uploading} className="press-effect" data-testid="profile-save">
                {saving ? <Loader2Icon className="animate-spin" /> : null} {t("common.saveChanges")}
              </Button>
            </div>
          </CardContent>
        </Card>
        <div className="lg:sticky lg:top-20 lg:self-start">
          <p className="mb-2 text-center text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("dprofile.preview")}</p>
          <DigitalProfileCard p={preview} labels={labels} />
        </div>
      </div>
    </PortalPage>
  );
}
