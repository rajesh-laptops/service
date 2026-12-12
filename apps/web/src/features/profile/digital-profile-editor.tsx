"use client";

import {
  CUSTOM_LINK_ICONS,
  DEFAULT_PROFILE_THEME,
  MAX_CUSTOM_LINKS,
  PROFILE_ALIGNS,
  PROFILE_AVATAR_SHAPES,
  PROFILE_BACKGROUNDS,
  PROFILE_BUTTON_KEYS,
  PROFILE_BUTTON_SHAPES,
  PROFILE_BUTTON_STYLES,
  PROFILE_COVER_HEIGHTS,
  PROFILE_FONTS,
  PROFILE_SHADOWS,
  PROFILE_TEMPLATES,
  SOCIAL_PLATFORMS,
  TEMPLATE_PRESETS,
  type ProfileTheme,
  type SocialKey,
} from "@lsc/constants";
import { saveDigitalProfileSchema, type QrStyle } from "@lsc/validation";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CameraIcon,
  EyeIcon,
  ExternalLinkIcon,
  GripVerticalIcon,
  ImageIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  Redo2Icon,
  RotateCcwIcon,
  ScanQrCodeIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { PortalPage } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/features/auth/auth-provider";
import { useHistory } from "@/hooks/use-history";
import { runCommand } from "@/lib/api/client";
import { uploadFiles } from "@/lib/data/uploads";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { BrandGlyph, DigitalProfileCard, LinkGlyph, mobile10, type ProfileButtons } from "./digital-profile-card";
import { profileUrl } from "./profile-url";

type CustomLink = { id: string; label: string; url: string; icon: string };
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
  logoUrl: string | null;
  showPhone: boolean;
  showWhatsapp: boolean;
  showEmail: boolean;
  published: boolean;
  theme: ProfileTheme;
  buttons: ProfileButtons;
  socials: Partial<Record<SocialKey, string>>;
  customLinks: CustomLink[];
  qrStyle: QrStyle | null;
};
type MediaField = "photoUrl" | "coverUrl" | "logoUrl";

const ALL_BUTTONS: ProfileButtons = { call: true, whatsapp: true, email: true, website: true, save: true, share: true };
const BUTTON_LABELS: Record<keyof ProfileButtons, string> = { call: "Call", whatsapp: "WhatsApp", email: "Email", website: "Website", save: "Save contact", share: "Share" };
const TEMPLATE_NAMES: Record<string, string> = { classic: "Classic", midnight: "Midnight", minimal: "Minimal", bold: "Bold", elegant: "Elegant", glass: "Glass" };
const nice = (s: string) => s.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const newId = () => `l${Math.random().toString(36).slice(2, 10)}`;

function Segmented<T extends string>({ value, options, onChange, testId }: { value: T; options: readonly T[]; onChange: (v: T) => void; testId?: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" data-testid={testId}>
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)} className={cn("rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors", value === o ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:border-primary/50 hover:bg-muted")}>
          {nice(o)}
        </button>
      ))}
    </div>
  );
}

/** Admin / staff / dealer: create and manage your shareable digital profile (laptoprefix.in/<username>). */
export function DigitalProfileEditor() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const h = useHistory<Form | null>(null);
  const form = h.value;
  const [loaded, setLoaded] = useState<Form | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<MediaField | null>(null);
  const [pct, setPct] = useState(0);
  const [showPreview, setShowPreview] = useState(false);
  const fileRefs = { photoUrl: useRef<HTMLInputElement>(null), coverUrl: useRef<HTMLInputElement>(null), logoUrl: useRef<HTMLInputElement>(null) };
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [dragId, setDragId] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    void runCommand<{ username: string | null; profile: (Partial<Form> & { socials?: Form["socials"] }) | null; suggestion: string }>("getMyDigitalProfile").then((res) => {
      if (!res.ok) {
        setLoadError(res.error.message);
        return;
      }
      setLoadError(null);
      const p = res.data.profile ?? {};
      setSaved(res.data.username);
      const f: Form = {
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
        logoUrl: p.logoUrl ?? null,
        showPhone: p.showPhone ?? true,
        showWhatsapp: p.showWhatsapp ?? true,
        showEmail: p.showEmail ?? true,
        published: p.published ?? true,
        theme: { ...DEFAULT_PROFILE_THEME, ...(p.theme ?? {}) },
        buttons: { ...ALL_BUTTONS, ...(p.buttons ?? {}) },
        socials: p.socials ?? {},
        customLinks: p.customLinks ?? [],
        qrStyle: p.qrStyle ?? null,
      };
      h.replace(f);
      setLoaded(f);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per user / retry
  }, [profile?.uid, attempt]);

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
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_minmax(0,420px)]">
          <div className="skeleton-shimmer h-[32rem] rounded-2xl bg-muted" />
          <div className="skeleton-shimmer hidden h-[32rem] rounded-[1.75rem] bg-muted lg:block" />
        </div>
      </PortalPage>
    );
  }

  const set = <K extends keyof Form>(k: K, v: Form[K], coalesce?: string) => {
    h.set((f) => (f ? { ...f, [k]: v } : f), coalesce ?? null);
    setErrors((e) => ({ ...e, [k]: "" }));
  };
  const setTheme = (patch: Partial<ProfileTheme>, coalesce?: string) => h.set((f) => (f ? { ...f, theme: { ...f.theme, ...patch } } : f), coalesce ?? null);
  const setLinks = (links: CustomLink[], coalesce?: string) => h.set((f) => (f ? { ...f, customLinks: links } : f), coalesce ?? null);

  const upload = async (file: File | undefined, field: MediaField) => {
    if (!file) return;
    if (!/^image\//.test(file.type) && !/\.(heic|heif)$/i.test(file.name)) return toast.error("Choose an image file.");
    if (file.size > 15 * 1024 * 1024) return toast.error("Image must be under 15 MB.");
    setUploading(field);
    setPct(0);
    try {
      const [url] = await uploadFiles([file], `profiles/${profile.uid}`, "image", (p) => setPct(Math.round(p.fraction * 100)));
      if (!url) throw new Error(t("photos.failed"));
      set(field, url);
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
      for (const i of parsed.error.issues) next[i.path.join(".")] ??= i.message;
      setErrors(next);
      toast.error("Please fix the highlighted fields.");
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
    // Keep the clean (normalised) values, e.g. "@name" → full social link.
    h.set((f) => (f ? { ...f, socials: parsed.data.socials as Form["socials"], customLinks: parsed.data.customLinks, website: parsed.data.website ?? "" } : f));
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
    logoUrl: form.logoUrl,
    phone: form.showPhone && form.phone ? form.phone : null,
    whatsapp: form.showWhatsapp && form.whatsapp ? form.whatsapp : null,
    email: form.showEmail && form.email ? form.email : null,
    website: form.website || null,
    theme: form.theme,
    buttons: form.buttons,
    // Preview shows socials as typed links; handles are turned into links on save.
    socials: Object.fromEntries(Object.entries(form.socials).filter(([, v]) => !!v).map(([k, v]) => [k, /^https?:\/\//.test(v!) ? v : SOCIAL_PLATFORMS.find((s) => s.key === k)!.fromHandle(v!)])),
    customLinks: form.customLinks.filter((l) => l.label && l.url),
    qrStyle: form.qrStyle,
  };
  const labels = { call: t("dprofile.call"), whatsapp: t("dprofile.whatsapp"), email: t("dprofile.email"), website: t("dprofile.website"), save: t("dprofile.saveContact"), share: t("dprofile.share"), copy: t("dprofile.copy"), copied: t("dprofile.copied"), qr: t("dprofile.qr"), downloadQr: t("dprofile.downloadQr") };
  const err = (k: string) => (errors[k] ? <span className="text-xs text-destructive">{errors[k]}</span> : null);
  const field = (k: string, label: string, input: ReactNode, hint?: string) => (
    <label className="grid grid-cols-1 gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {input}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      {err(k)}
    </label>
  );
  const dirty = JSON.stringify(form) !== JSON.stringify(loaded);

  const moveLink = (id: string, to: number) => {
    const list = [...form.customLinks];
    const from = list.findIndex((l) => l.id === id);
    if (from < 0 || to < 0 || to >= list.length) return;
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item!);
    setLinks(list);
  };

  const mediaButton = (fieldName: MediaField, label: ReactNode, testId: string) => (
    <>
      <Button size="sm" variant="secondary" onClick={() => fileRefs[fieldName].current?.click()} disabled={!!uploading} data-testid={testId}>
        {uploading === fieldName ? <><Loader2Icon className="animate-spin" /> {pct}%</> : label}
      </Button>
      <input ref={fileRefs[fieldName]} type="file" accept="image/*,.heic,.heif" className="sr-only" onChange={(e) => { void upload(e.target.files?.[0], fieldName); e.target.value = ""; }} />
    </>
  );

  return (
    <PortalPage
      title={t("dprofile.title")}
      description={t("dprofile.hint")}
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="icon" onClick={h.undo} disabled={!h.canUndo} aria-label="Undo" title="Undo" data-testid="profile-undo"><Undo2Icon /></Button>
          <Button variant="outline" size="icon" onClick={h.redo} disabled={!h.canRedo} aria-label="Redo" title="Redo" data-testid="profile-redo"><Redo2Icon /></Button>
          <Button variant="outline" size="sm" onClick={() => loaded && h.reset(loaded)} disabled={!dirty} title="Back to the last saved version" data-testid="profile-reset"><RotateCcwIcon /> Reset</Button>
          {saved ? <Button asChild variant="outline" size="sm"><a href={profileUrl(saved)} target="_blank" rel="noreferrer"><ExternalLinkIcon /> {t("dprofile.open")}</a></Button> : null}
          <Button size="sm" onClick={() => void save()} disabled={saving || !!uploading} className="press-effect" data-testid="profile-save">
            {saving ? <Loader2Icon className="animate-spin" /> : null} {t("common.saveChanges")}
          </Button>
        </div>
      }
    >
      <div className="mb-3 flex justify-end lg:hidden">
        <Button variant="outline" size="sm" onClick={() => setShowPreview((v) => !v)} aria-pressed={showPreview} data-testid="profile-preview-toggle">
          {showPreview ? <><PencilIcon /> Edit</> : <><EyeIcon /> Preview</>}
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <Card className={cn("min-w-0", showPreview && "hidden lg:block")}>
          <CardContent className="p-4 sm:p-6">
            <Tabs defaultValue="profile">
              <TabsList className="w-full justify-start overflow-x-auto">
                <TabsTrigger value="profile">Profile</TabsTrigger>
                <TabsTrigger value="links" data-testid="profile-tab-links">Links</TabsTrigger>
                <TabsTrigger value="design" data-testid="profile-tab-design">Design</TabsTrigger>
                <TabsTrigger value="visibility">Visibility</TabsTrigger>
              </TabsList>

              {/* ------------------------------ Profile ------------------------------ */}
              <TabsContent value="profile" className="mt-5 space-y-5">
                <div className="space-y-2">
                  <p className="text-sm font-medium">{t("dprofile.cover")}</p>
                  <div className="relative">
                    <div className="relative h-32 overflow-hidden rounded-2xl" style={{ background: `linear-gradient(135deg, ${form.theme.accent}, color-mix(in srgb, ${form.theme.accent} 55%, #0B1220))` }}>
                      {form.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- cover preview
                        <img src={form.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
                      ) : null}
                      <div className="absolute right-2 bottom-2 flex gap-2">
                        {mediaButton("coverUrl", <><ImageIcon /> {form.coverUrl ? t("dprofile.changeCover") : t("dprofile.addCover")}</>, "profile-cover-btn")}
                        {form.coverUrl ? <Button size="sm" variant="secondary" onClick={() => set("coverUrl", null)}>{t("common.remove")}</Button> : null}
                      </div>
                    </div>
                    {/* photo overlaps the cover, as on the card */}
                    <div className="-mt-10 ml-4 flex items-end gap-3">
                      {form.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- profile photo preview
                        <img src={form.photoUrl} alt="" className="size-20 rounded-full border-4 border-card object-cover shadow-md" />
                      ) : (
                        <div className="flex size-20 items-center justify-center rounded-full border-4 border-card bg-muted text-muted-foreground shadow-md"><CameraIcon /></div>
                      )}
                      <div className="flex flex-wrap gap-2 pb-1">
                        {mediaButton("photoUrl", <><CameraIcon /> {t("dprofile.photo")}</>, "profile-photo-btn")}
                        {form.photoUrl ? <Button size="sm" variant="ghost" onClick={() => set("photoUrl", null)}>{t("common.remove")}</Button> : null}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">{t("dprofile.coverHint")}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
                  {form.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- logo preview
                    <img src={form.logoUrl} alt="" className="h-10 max-w-28 rounded-md bg-white object-contain p-1 ring-1 ring-border" />
                  ) : (
                    <div className="flex h-10 w-16 items-center justify-center rounded-md bg-muted text-[10px] text-muted-foreground">Logo</div>
                  )}
                  <div className="min-w-0 flex-1 text-xs text-muted-foreground">Business logo shown on the cover (PNG with transparent background looks best).</div>
                  {mediaButton("logoUrl", <><ImageIcon /> {form.logoUrl ? "Change logo" : "Add logo"}</>, "profile-logo-btn")}
                  {form.logoUrl ? <Button size="sm" variant="ghost" onClick={() => set("logoUrl", null)}>{t("common.remove")}</Button> : null}
                </div>
                {field("username", t("dprofile.username"), (
                  <div className="flex items-center rounded-md border border-input bg-background focus-within:ring-2 focus-within:ring-ring">
                    <span className="pl-3 text-sm text-muted-foreground">laptoprefix.in/</span>
                    <Input value={form.username} onChange={(e) => set("username", e.target.value.toLowerCase().replace(/\s+/g, "-"), "username")} className="border-0 pl-0.5 shadow-none focus-visible:ring-0" maxLength={30} data-testid="profile-username" />
                  </div>
                ))}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {field("displayName", t("dprofile.name"), <Input value={form.displayName} onChange={(e) => set("displayName", e.target.value, "displayName")} maxLength={80} />)}
                  {field("designation", t("dprofile.designation"), <Input value={form.designation} onChange={(e) => set("designation", e.target.value, "designation")} maxLength={80} />)}
                  {field("company", t("dprofile.company"), <Input value={form.company} onChange={(e) => set("company", e.target.value, "company")} maxLength={100} />)}
                  {field("website", t("dprofile.websiteUrl"), <Input value={form.website} onChange={(e) => set("website", e.target.value, "website")} placeholder="https://" />)}
                </div>
                {field("about", t("dprofile.about"), <Textarea value={form.about} onChange={(e) => set("about", e.target.value, "about")} maxLength={400} rows={3} />)}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {(["phone", "whatsapp", "email"] as const).map((k) => {
                    const showKey = (k === "phone" ? "showPhone" : k === "whatsapp" ? "showWhatsapp" : "showEmail") as "showPhone" | "showWhatsapp" | "showEmail";
                    return (
                      <div key={k} className="space-y-1.5">
                        {field(k, t(`dprofile.${k}Label`), <Input type={k === "email" ? "email" : "tel"} inputMode={k === "email" ? "email" : "numeric"} value={form[k]} onChange={(e) => set(k, k === "email" ? e.target.value : e.target.value.replace(/[^\d+ ]/g, ""), k)} maxLength={k === "email" ? 120 : 15} />)}
                        <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={form[showKey]} onCheckedChange={(v) => set(showKey, v)} /> {t("dprofile.showPublic")}</label>
                      </div>
                    );
                  })}
                </div>
              </TabsContent>

              {/* ------------------------------- Links ------------------------------- */}
              <TabsContent value="links" className="mt-5 space-y-6">
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold">Social media</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {SOCIAL_PLATFORMS.map((s) => (
                      <label key={s.key} className="grid grid-cols-1 gap-1.5 text-sm">
                        <span className="flex items-center gap-2 font-medium"><BrandGlyph brand={s.key} className="size-4" /> {s.label}</span>
                        <Input value={form.socials[s.key as SocialKey] ?? ""} onChange={(e) => h.set((f) => (f ? { ...f, socials: { ...f.socials, [s.key]: e.target.value } } : f), `social:${s.key}`)} placeholder={s.placeholder} maxLength={300} data-testid={`profile-social-${s.key}`} />
                        {err(`socials.${s.key}`)}
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">Type a handle like @laptoprefix or paste the full link. Only filled-in platforms appear on your card.</p>
                </section>

                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Custom links <span className="font-normal text-muted-foreground">({form.customLinks.length}/{MAX_CUSTOM_LINKS})</span></h3>
                    <Button size="sm" variant="outline" disabled={form.customLinks.length >= MAX_CUSTOM_LINKS} onClick={() => setLinks([...form.customLinks, { id: newId(), label: "", url: "", icon: "link" }])} data-testid="profile-add-link"><PlusIcon /> Add link</Button>
                  </div>
                  {form.customLinks.length === 0 ? <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">Add links to your shop, Google Maps, price list, GitHub, Spotify…</p> : null}
                  <ul className="space-y-2" data-testid="profile-link-list">
                    {form.customLinks.map((l, i) => (
                      <li
                        key={l.id}
                        draggable
                        onDragStart={(e) => { setDragId(l.id); e.dataTransfer.effectAllowed = "move"; }}
                        onDragOver={(e) => { e.preventDefault(); if (dragId && dragId !== l.id) moveLink(dragId, i); }}
                        onDragEnd={() => setDragId(null)}
                        className={cn("grid gap-2 rounded-xl border border-border bg-background p-3 sm:grid-cols-[auto_9rem_1fr_1.4fr_auto] sm:items-center", dragId === l.id && "opacity-60 ring-2 ring-primary/40")}
                      >
                        <span className="hidden cursor-grab text-muted-foreground sm:block" aria-hidden="true"><GripVerticalIcon className="size-4" /></span>
                        <Select value={l.icon} onValueChange={(v) => setLinks(form.customLinks.map((x) => (x.id === l.id ? { ...x, icon: v } : x)))}>
                          <SelectTrigger aria-label="Icon"><span className="flex items-center gap-2"><LinkGlyph icon={l.icon} className="size-4" /> <SelectValue /></span></SelectTrigger>
                          <SelectContent>{CUSTOM_LINK_ICONS.map((ic) => <SelectItem key={ic} value={ic}>{nice(ic)}</SelectItem>)}</SelectContent>
                        </Select>
                        <Input value={l.label} placeholder="Label" maxLength={40} onChange={(e) => setLinks(form.customLinks.map((x) => (x.id === l.id ? { ...x, label: e.target.value } : x)), `ll:${l.id}`)} aria-label="Link label" />
                        <Input value={l.url} placeholder="https://" maxLength={500} onChange={(e) => setLinks(form.customLinks.map((x) => (x.id === l.id ? { ...x, url: e.target.value } : x)), `lu:${l.id}`)} aria-label="Link address" />
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" onClick={() => moveLink(l.id, i - 1)} disabled={i === 0} aria-label="Move up"><ArrowUpIcon /></Button>
                          <Button size="icon" variant="ghost" onClick={() => moveLink(l.id, i + 1)} disabled={i === form.customLinks.length - 1} aria-label="Move down"><ArrowDownIcon /></Button>
                          <Button size="icon" variant="ghost" onClick={() => setLinks(form.customLinks.filter((x) => x.id !== l.id))} aria-label="Remove link"><Trash2Icon /></Button>
                        </div>
                        {err(`customLinks.${i}.label`) ?? err(`customLinks.${i}.url`)}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">Drag to reorder, or use the arrows.</p>
                </section>

                <section className="space-y-3">
                  <h3 className="text-sm font-semibold">Buttons on the card</h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {PROFILE_BUTTON_KEYS.map((k) => (
                      <label key={k} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                        {BUTTON_LABELS[k]}
                        <Switch checked={form.buttons[k]} onCheckedChange={(v) => h.set((f) => (f ? { ...f, buttons: { ...f.buttons, [k]: v } } : f))} data-testid={`profile-btn-${k}`} />
                      </label>
                    ))}
                  </div>
                </section>
              </TabsContent>

              {/* ------------------------------- Design ------------------------------ */}
              <TabsContent value="design" className="mt-5 space-y-6">
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold">Templates</h3>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {PROFILE_TEMPLATES.map((tpl) => {
                      const th = TEMPLATE_PRESETS[tpl];
                      const active = form.theme.template === tpl;
                      return (
                        <button key={tpl} type="button" onClick={() => setTheme({ ...th })} aria-pressed={active} className={cn("overflow-hidden rounded-xl border text-left transition-[border-color,box-shadow]", active ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/40")} data-testid={`profile-template-${tpl}`}>
                          <div className="h-10" style={{ background: `linear-gradient(135deg, ${th.accent}, color-mix(in srgb, ${th.accent} 55%, #0B1220))` }} />
                          <div className={cn("flex items-center gap-2 px-2.5 py-2", th.background === "dark" ? "bg-slate-900 text-white" : "bg-white text-slate-900")}>
                            <span className={cn("-mt-6 size-7 border-2", th.background === "dark" ? "border-slate-900" : "border-white", th.avatarShape === "circle" ? "rounded-full" : "rounded-md")} style={{ background: th.accent }} />
                            <span className="text-xs font-semibold">{TEMPLATE_NAMES[tpl]}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="grid grid-cols-1 gap-1.5 text-sm">
                    <span className="font-medium">Accent colour</span>
                    <span className="flex items-center gap-2">
                      <input type="color" value={form.theme.accent} onChange={(e) => setTheme({ accent: e.target.value.toUpperCase() }, "accent")} className="size-9 cursor-pointer rounded-md border border-input bg-background p-0.5" aria-label="Accent colour" data-testid="profile-accent" />
                      <Input value={form.theme.accent} onChange={(e) => /^#[0-9a-fA-F]{6}$/.test(e.target.value) && setTheme({ accent: e.target.value.toUpperCase() }, "accent")} className="font-mono uppercase" maxLength={7} />
                    </span>
                  </label>
                  <label className="grid grid-cols-1 gap-1.5 text-sm"><span className="font-medium">Background</span><Segmented value={form.theme.background} options={PROFILE_BACKGROUNDS} onChange={(v) => setTheme({ background: v })} testId="profile-bg" /></label>
                  <label className="grid grid-cols-1 gap-1.5 text-sm"><span className="font-medium">Typography</span><Segmented value={form.theme.font} options={PROFILE_FONTS} onChange={(v) => setTheme({ font: v })} /></label>
                  <label className="grid grid-cols-1 gap-1.5 text-sm"><span className="font-medium">Layout</span><Segmented value={form.theme.align} options={PROFILE_ALIGNS} onChange={(v) => setTheme({ align: v })} /></label>
                  <label className="grid grid-cols-1 gap-1.5 text-sm"><span className="font-medium">Button shape</span><Segmented value={form.theme.buttonShape} options={PROFILE_BUTTON_SHAPES} onChange={(v) => setTheme({ buttonShape: v })} /></label>
                  <label className="grid grid-cols-1 gap-1.5 text-sm"><span className="font-medium">Button style</span><Segmented value={form.theme.buttonStyle} options={PROFILE_BUTTON_STYLES} onChange={(v) => setTheme({ buttonStyle: v })} testId="profile-button-style" /></label>
                  <label className="grid grid-cols-1 gap-1.5 text-sm"><span className="font-medium">Photo shape</span><Segmented value={form.theme.avatarShape} options={PROFILE_AVATAR_SHAPES} onChange={(v) => setTheme({ avatarShape: v })} /></label>
                  <label className="grid grid-cols-1 gap-1.5 text-sm"><span className="font-medium">Cover height</span><Segmented value={form.theme.coverHeight} options={PROFILE_COVER_HEIGHTS} onChange={(v) => setTheme({ coverHeight: v })} /></label>
                  <label className="grid grid-cols-1 gap-1.5 text-sm"><span className="font-medium">Shadow</span><Segmented value={form.theme.shadow} options={PROFILE_SHADOWS} onChange={(v) => setTheme({ shadow: v })} /></label>
                  <label className="flex items-center justify-between gap-2 self-end rounded-lg border border-border px-3 py-2 text-sm">Card border <Switch checked={form.theme.border} onCheckedChange={(v) => setTheme({ border: v })} /></label>
                </section>
                <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
                  <div className="text-sm">
                    <p className="font-semibold">QR code on your card</p>
                    <p className="text-xs text-muted-foreground">{form.qrStyle ? "Using your custom style from the QR Studio." : "Standard style. Design a branded one in the QR Studio."}</p>
                  </div>
                  <div className="flex gap-2">
                    {form.qrStyle ? <Button size="sm" variant="ghost" onClick={() => set("qrStyle", null)}>Use standard</Button> : null}
                    <Button size="sm" variant="outline" asChild><Link href={`/${profile.role}/qr-studio`}><ScanQrCodeIcon /> Open QR Studio</Link></Button>
                  </div>
                </section>
              </TabsContent>

              {/* ----------------------------- Visibility ---------------------------- */}
              <TabsContent value="visibility" className="mt-5 space-y-4">
                <p className="text-sm text-muted-foreground">{t("dprofile.privacy")}</p>
                <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3 text-sm">
                  <span><span className="block font-medium">{t("dprofile.publish")}</span><span className="text-xs text-muted-foreground">{t("dprofile.publishHint")}</span></span>
                  <Switch checked={form.published} onCheckedChange={(v) => set("published", v)} />
                </label>
              </TabsContent>
            </Tabs>
            {Object.values(errors).some(Boolean) ? <p className="mt-4 text-sm text-destructive" role="alert">Some fields need attention — check each tab.</p> : null}
          </CardContent>
        </Card>
        <div className={cn("lg:sticky lg:top-20 lg:self-start", !showPreview && "hidden lg:block")}>
          <p className="mb-2 text-center text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("dprofile.preview")}</p>
          <div className="rounded-[2rem] p-3 sm:p-4" style={{ background: form.theme.background === "dark" ? "#020617" : `color-mix(in srgb, ${form.theme.accent} 8%, transparent)` }}>
            <DigitalProfileCard p={preview} labels={labels} />
          </div>
        </div>
      </div>
    </PortalPage>
  );
}
