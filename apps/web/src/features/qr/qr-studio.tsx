"use client";

import {
  QR_CONTENT_TYPES,
  QR_CORNER_DOT_TYPES,
  QR_CORNER_SQUARE_TYPES,
  QR_DOT_TYPES,
  QR_FRAME_STYLES,
  QR_LOGO_SHAPES,
  qrStyleSchema,
  type QrContentType,
  type QrStyle,
} from "@lsc/validation";
import {
  AtSignIcon,
  Building2Icon,
  CalendarDaysIcon,
  CopyIcon,
  DownloadIcon,
  FolderOpenIcon,
  GlobeIcon,
  ImagePlusIcon,
  IndianRupeeIcon,
  Loader2Icon,
  MailIcon,
  MapPinIcon,
  MessageCircleIcon,
  PhoneIcon,
  Redo2Icon,
  RotateCcwIcon,
  SaveIcon,
  SmartphoneIcon,
  Trash2Icon,
  TypeIcon,
  Undo2Icon,
  UserRoundIcon,
  UserSquare2Icon,
  WifiIcon,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { cn } from "@/lib/utils";
import { profileUrl } from "@/features/profile/profile-url";
import { buildQrPayload, QR_TYPES, type QrFields } from "./payload";
import { DEFAULT_QR_STYLE, QR_STYLE_PRESETS } from "./presets";
import { QrPreview, type ScanState } from "./qr-preview";
import { designWarnings, downloadBlob, exportQr, prepareLogoFile, type QrExportFormat } from "./render";

const TYPE_ICONS: Record<QrContentType, LucideIcon> = {
  business: Building2Icon,
  profile: UserRoundIcon,
  social: AtSignIcon,
  website: GlobeIcon,
  whatsapp: MessageCircleIcon,
  vcard: UserSquare2Icon,
  wifi: WifiIcon,
  email: MailIcon,
  phone: PhoneIcon,
  location: MapPinIcon,
  payment: IndianRupeeIcon,
  event: CalendarDaysIcon,
  app: SmartphoneIcon,
  text: TypeIcon,
};

interface Design {
  designId: string | null;
  name: string;
  type: QrContentType;
  /** Values per type, so switching type and back keeps what was typed. */
  fields: Partial<Record<QrContentType, QrFields>>;
  style: QrStyle;
}

interface SavedDesign {
  id: string;
  name: string;
  type: QrContentType;
  fields: QrFields;
  payload: string;
  style: QrStyle;
  updatedAtMs: number | null;
}

const label = (s: string) => s.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const rid = () => `qr_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

function Segmented<T extends string>({ value, options, onChange, testId }: { value: T; options: readonly T[]; onChange: (v: T) => void; testId?: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" data-testid={testId}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          onClick={() => onChange(o)}
          className={cn("rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors", value === o ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:border-primary/50 hover:bg-muted")}
        >
          {label(o)}
        </button>
      ))}
    </div>
  );
}

function ColorField({ label: l, value, onChange, testId }: { label: string; value: string; onChange: (v: string) => void; testId?: string }) {
  // Local draft only while typing; otherwise always show the current value (undo/redo, presets).
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value;
  return (
    <label className="grid grid-cols-1 gap-1.5 text-sm">
      <span className="font-medium">{l}</span>
      <span className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="size-9 shrink-0 cursor-pointer rounded-md border border-input bg-background p-0.5" aria-label={l} data-testid={testId} />
        <Input
          value={text}
          onChange={(e) => {
            setDraft(e.target.value);
            if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) onChange(e.target.value.toUpperCase());
          }}
          onBlur={() => setDraft(null)}
          className="font-mono uppercase"
          maxLength={7}
        />
      </span>
    </label>
  );
}

function Slider({ label: l, value, min, max, step = 1, format, onChange, testId }: { label: string; value: number; min: number; max: number; step?: number; format?: (v: number) => string; onChange: (v: number) => void; testId?: string }) {
  return (
    <label className="grid grid-cols-1 gap-1.5 text-sm">
      <span className="flex justify-between font-medium">
        {l} <span className="font-mono text-xs text-muted-foreground">{format ? format(value) : value}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--color-primary)]" data-testid={testId} />
    </label>
  );
}

function Field({ label: l, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="grid grid-cols-1 gap-1.5 text-sm">
      <span className="font-medium">{l}</span>
      {children}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

/** QR Studio: design, check, export and save QR codes (admin, staff and dealer). */
export function QrStudio() {
  const { profile } = useAuth();
  const [myUsername, setMyUsername] = useState<string | null>(null);
  const initial: Design = { designId: null, name: "My QR code", type: "business", fields: { business: { url: "https://laptoprefix.in" } }, style: DEFAULT_QR_STYLE };
  const h = useHistory<Design>(initial);
  const d = h.value;
  const [scan, setScan] = useState<ScanState>("idle");
  const [format, setFormat] = useState<QrExportFormat>("png");
  const [exportSize, setExportSize] = useState(2048);
  const [busy, setBusy] = useState<null | "export" | "save" | "logo" | "apply">(null);
  const [saved, setSaved] = useState<SavedDesign[] | null>(null);
  const [tab, setTab] = useState("content");
  const logoRef = useRef<HTMLInputElement>(null);

  const fields = useMemo(() => d.fields[d.type] ?? {}, [d.fields, d.type]);
  const result = useMemo(() => buildQrPayload(d.type, fields, { origin: typeof window !== "undefined" ? window.location.origin : undefined }), [d.type, fields]);
  const warnings = useMemo(() => designWarnings(d.style), [d.style]);
  const blocking = warnings.some((w) => w.level === "error");

  const setStyle = useCallback((patch: Partial<QrStyle>, key?: string) => h.set((x) => ({ ...x, style: { ...x.style, ...patch } }), key ?? null), [h]);
  const setLogo = (patch: Partial<QrStyle["logo"]>, key?: string) => h.set((x) => ({ ...x, style: { ...x.style, logo: { ...x.style.logo, ...patch } } }), key ?? null);
  const setFrame = (patch: Partial<QrStyle["frame"]>, key?: string) => h.set((x) => ({ ...x, style: { ...x.style, frame: { ...x.style.frame, ...patch } } }), key ?? null);
  const setField = (name: string, value: string) => h.set((x) => ({ ...x, fields: { ...x.fields, [x.type]: { ...(x.fields[x.type] ?? {}), [name]: value } } }), `field:${d.type}:${name}`);

  const loadSaved = useCallback(async () => {
    const res = await runCommand<{ designs: SavedDesign[] }>("listMyQrDesigns");
    if (res.ok) setSaved(res.data.designs);
    else toast.error(res.error.message);
  }, []);

  useEffect(() => {
    if (!profile) return;
    void Promise.resolve().then(loadSaved);
    void runCommand<{ username: string | null }>("getMyDigitalProfile").then((res) => {
      if (res.ok && res.data.username) {
        setMyUsername(res.data.username);
        h.set((x) => (x.fields.profile ? x : { ...x, fields: { ...x.fields, profile: { url: profileUrl(res.data.username!) } } }));
      }
    });
    // Keyboard: Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z / Ctrl+Y
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement)?.closest?.("input, textarea")) return;
      if (e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) h.redo();
        else h.undo();
      } else if (e.key.toLowerCase() === "y") {
        e.preventDefault();
        h.redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per signed-in user
  }, [profile?.uid]);

  const canExport = !!result.payload && scan === "ok" && !blocking;

  const doExport = async () => {
    if (!result.payload) return;
    setBusy("export");
    try {
      const blob = await exportQr(result.payload, d.style, format, exportSize);
      const safeName = (d.name || "qr-code").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "qr-code";
      downloadBlob(blob, `${safeName}.${format}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(null);
    }
  };

  const save = async (asCopy = false) => {
    if (!result.payload) return toast.error(result.error ?? "Fill in the QR content first.");
    setBusy("save");
    const res = await runCommand<{ designId: string }>("saveQrDesign", {
      ...(d.designId && !asCopy ? { designId: d.designId } : {}),
      name: asCopy ? `${d.name} (copy)`.slice(0, 60) : d.name,
      type: d.type,
      fields,
      payload: result.payload,
      style: d.style,
      clientRequestId: rid(),
    });
    setBusy(null);
    if (!res.ok) return toast.error(res.error.message);
    h.set((x) => ({ ...x, designId: res.data.designId, name: asCopy ? `${x.name} (copy)`.slice(0, 60) : x.name }));
    toast.success(asCopy ? "Saved as a copy" : "QR code saved");
    void loadSaved();
  };

  const open = (s: SavedDesign) => {
    h.reset({ designId: s.id, name: s.name, type: s.type, fields: { ...d.fields, [s.type]: s.fields }, style: qrStyleSchema.parse(s.style) });
    setTab("content");
    toast.success(`Opened “${s.name}”`);
  };

  const remove = async (s: SavedDesign) => {
    if (!window.confirm(`Delete “${s.name}”?`)) return;
    const res = await runCommand("deleteQrDesign", { designId: s.id });
    if (!res.ok) return toast.error(res.error.message);
    if (d.designId === s.id) h.set((x) => ({ ...x, designId: null }));
    toast.success("Deleted");
    void loadSaved();
  };

  /** Puts this style on the person's digital profile card (their profile link stays the content). */
  const applyToProfile = async () => {
    setBusy("apply");
    const res = await runCommand<{ username: string | null; profile: Record<string, unknown> | null }>("getMyDigitalProfile");
    if (!res.ok || !res.data.profile?.username) {
      setBusy(null);
      return toast.error(res.ok ? "Create your digital profile first." : res.error.message);
    }
    const out = await runCommand("saveDigitalProfile", { ...res.data.profile, qrStyle: d.style });
    setBusy(null);
    if (!out.ok) return toast.error(out.error.message);
    toast.success("Your profile card now uses this QR style");
  };

  const onLogo = async (file: File | undefined) => {
    if (!file) return;
    setBusy("logo");
    try {
      const src = await prepareLogoFile(file);
      setLogo({ src });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Logo could not be used");
    } finally {
      setBusy(null);
    }
  };

  const def = QR_TYPES.find((x) => x.type === d.type)!;

  return (
    <PortalPage
      title="QR Studio"
      description="Design branded QR codes that always scan. Every change is checked live."
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="icon" onClick={h.undo} disabled={!h.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" data-testid="qr-undo"><Undo2Icon /></Button>
          <Button variant="outline" size="icon" onClick={h.redo} disabled={!h.canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" data-testid="qr-redo"><Redo2Icon /></Button>
          <Button variant="outline" size="sm" onClick={() => h.reset({ ...initial, designId: null })} data-testid="qr-reset"><RotateCcwIcon /> Reset</Button>
          <Button variant="outline" size="sm" onClick={() => void save(true)} disabled={!result.payload || busy !== null} data-testid="qr-duplicate"><CopyIcon /> Duplicate</Button>
          <Button size="sm" onClick={() => void save(false)} disabled={!result.payload || busy !== null} data-testid="qr-save">
            {busy === "save" ? <Loader2Icon className="animate-spin" /> : <SaveIcon />} {d.designId ? "Save changes" : "Save"}
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <Card className="min-w-0">
          <CardContent className="space-y-5 p-4 sm:p-6">
            <Field label="Name">
              <Input value={d.name} onChange={(e) => h.set((x) => ({ ...x, name: e.target.value.slice(0, 60) }), "name")} maxLength={60} data-testid="qr-name" />
            </Field>
            <Tabs value={tab} onValueChange={setTab}>
              <TabsList className="w-full justify-start overflow-x-auto">
                <TabsTrigger value="content">Content</TabsTrigger>
                <TabsTrigger value="design">Design</TabsTrigger>
                <TabsTrigger value="logo">Logo</TabsTrigger>
                <TabsTrigger value="frame">Frame</TabsTrigger>
                <TabsTrigger value="saved" data-testid="qr-tab-saved">My QR codes{saved ? ` (${saved.length})` : ""}</TabsTrigger>
              </TabsList>

              <TabsContent value="content" className="mt-4 space-y-5">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7" role="radiogroup" aria-label="QR type">
                  {QR_CONTENT_TYPES.map((type) => {
                    const Icon = TYPE_ICONS[type];
                    const meta = QR_TYPES.find((x) => x.type === type)!;
                    return (
                      <button
                        key={type}
                        type="button"
                        role="radio"
                        aria-checked={d.type === type}
                        onClick={() => h.set((x) => ({ ...x, type }))}
                        className={cn("flex flex-col items-center gap-1.5 rounded-xl border p-3 text-center text-xs font-medium transition-[border-color,background-color,box-shadow]", d.type === type ? "border-primary bg-primary-soft/60 text-foreground shadow-sm" : "border-border hover:border-primary/40 hover:bg-muted/60")}
                        data-testid={`qr-type-${type}`}
                      >
                        <Icon className={cn("size-5", d.type === type ? "text-primary" : "text-muted-foreground")} />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-sm text-muted-foreground">{def.hint}</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {def.fields.map((f) => {
                    const value = fields[f.name] ?? (f.type === "select" ? (f.options?.[0]?.value ?? "") : "");
                    const wide = f.type === "textarea";
                    return (
                      <div key={f.name} className={wide ? "sm:col-span-2" : undefined}>
                        <Field label={`${f.label}${f.required ? " *" : ""}`}>
                          {f.type === "select" ? (
                            <Select value={value} onValueChange={(v) => setField(f.name, v)}>
                              <SelectTrigger data-testid={`qr-field-${f.name}`}><SelectValue /></SelectTrigger>
                              <SelectContent>{f.options!.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                            </Select>
                          ) : f.type === "textarea" ? (
                            <Textarea value={value} onChange={(e) => setField(f.name, e.target.value)} rows={3} maxLength={1000} data-testid={`qr-field-${f.name}`} />
                          ) : (
                            <Input type={f.type === "password" ? "text" : (f.type ?? "text")} value={value} placeholder={f.placeholder} onChange={(e) => setField(f.name, e.target.value)} autoComplete="off" data-testid={`qr-field-${f.name}`} />
                          )}
                        </Field>
                      </div>
                    );
                  })}
                </div>
                {d.type === "profile" && !myUsername ? <p className="text-xs text-muted-foreground">Tip: create your digital profile first; its link is filled in here automatically.</p> : null}
                {result.error ? <p className="text-sm text-destructive" data-testid="qr-content-error">{result.error}</p> : null}
                {result.payload ? (
                  <details className="rounded-lg border border-border bg-muted/30 p-3 text-xs">
                    <summary className="cursor-pointer font-medium">What this QR contains</summary>
                    <pre className="mt-2 break-all whitespace-pre-wrap text-muted-foreground" data-testid="qr-payload">{result.payload}</pre>
                  </details>
                ) : null}
              </TabsContent>

              <TabsContent value="design" className="mt-4 space-y-6">
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold">Templates</h3>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 xl:grid-cols-9">
                    {QR_STYLE_PRESETS.map((pr) => (
                      <button key={pr.id} type="button" onClick={() => setStyle({ ...pr.style, logo: pr.style.logo.src ? pr.style.logo : d.style.logo.src ? d.style.logo : pr.style.logo })} className="group rounded-xl border border-border p-1.5 text-center text-[11px] font-medium transition-colors hover:border-primary/50" data-testid={`qr-preset-${pr.id}`}>
                        <QrPreview payload="https://laptoprefix.in" style={pr.style} size={180} showStatus={false} alt={pr.name} />
                        <span className="mt-1 block truncate">{pr.name}</span>
                      </button>
                    ))}
                  </div>
                </section>
                <section className="grid grid-cols-1 gap-4">
                  <Field label="Pattern"><Segmented value={d.style.dotType} options={QR_DOT_TYPES} onChange={(v) => setStyle({ dotType: v })} testId="qr-dots" /></Field>
                  <Field label="Corner frames"><Segmented value={d.style.cornerSquareType} options={QR_CORNER_SQUARE_TYPES} onChange={(v) => setStyle({ cornerSquareType: v })} testId="qr-corner-square" /></Field>
                  <Field label="Corner centres"><Segmented value={d.style.cornerDotType} options={QR_CORNER_DOT_TYPES} onChange={(v) => setStyle({ cornerDotType: v })} testId="qr-corner-dot" /></Field>
                </section>
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <ColorField label="Code colour" value={d.style.fg} onChange={(v) => setStyle({ fg: v }, "fg")} testId="qr-fg" />
                  <div className="grid grid-cols-1 gap-2">
                    <label className="flex items-center justify-between text-sm font-medium">Gradient <Switch checked={!!d.style.fg2} onCheckedChange={(on) => setStyle({ fg2: on ? "#7C3AED" : null })} data-testid="qr-gradient" /></label>
                    {d.style.fg2 ? <ColorField label="Second colour" value={d.style.fg2} onChange={(v) => setStyle({ fg2: v }, "fg2")} /> : <p className="text-xs text-muted-foreground">Blend two colours across the code.</p>}
                  </div>
                  {d.style.fg2 ? (
                    <>
                      <Field label="Gradient type"><Segmented value={d.style.gradientType} options={["linear", "radial"] as const} onChange={(v) => setStyle({ gradientType: v })} /></Field>
                      {d.style.gradientType === "linear" ? <Slider label="Angle" value={d.style.gradientRotation} min={0} max={360} format={(v) => `${v}°`} onChange={(v) => setStyle({ gradientRotation: v }, "rot")} /> : <span />}
                    </>
                  ) : null}
                  <div className="grid grid-cols-1 gap-2">
                    <label className="flex items-center justify-between text-sm font-medium">Different corner colour <Switch checked={!!d.style.cornerColor} onCheckedChange={(on) => setStyle({ cornerColor: on ? "#C2410C" : null })} /></label>
                    {d.style.cornerColor ? <ColorField label="Corner colour" value={d.style.cornerColor} onChange={(v) => setStyle({ cornerColor: v }, "cc")} /> : null}
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <label className="flex items-center justify-between text-sm font-medium">Transparent background <Switch checked={d.style.transparent} onCheckedChange={(on) => setStyle({ transparent: on })} data-testid="qr-transparent" /></label>
                    {!d.style.transparent ? <ColorField label="Background" value={d.style.bg} onChange={(v) => setStyle({ bg: v }, "bg")} testId="qr-bg" /> : null}
                  </div>
                </section>
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Error correction" hint={d.style.logo.src ? "Locked to H (highest) because the code has a logo." : "Higher survives damage and logos, but makes a denser code."}>
                    <Select value={d.style.logo.src ? "H" : d.style.ecc} onValueChange={(v) => setStyle({ ecc: v as QrStyle["ecc"] })} disabled={!!d.style.logo.src}>
                      <SelectTrigger data-testid="qr-ecc"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="L">L — 7%</SelectItem>
                        <SelectItem value="M">M — 15%</SelectItem>
                        <SelectItem value="Q">Q — 25%</SelectItem>
                        <SelectItem value="H">H — 30%</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Slider label="Margin (quiet zone)" value={d.style.quietZone} min={1} max={8} format={(v) => `${v} modules`} onChange={(v) => setStyle({ quietZone: v }, "qz")} />
                </section>
              </TabsContent>

              <TabsContent value="logo" className="mt-4 space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" onClick={() => logoRef.current?.click()} disabled={busy === "logo"} data-testid="qr-logo-upload">
                    {busy === "logo" ? <Loader2Icon className="animate-spin" /> : <ImagePlusIcon />} Upload logo
                  </Button>
                  <Button variant="outline" onClick={() => setLogo({ src: "/brand/mark.webp" })}>Use LAPTOPREFIX logo</Button>
                  {d.style.logo.src ? <Button variant="ghost" onClick={() => setLogo({ src: null })}>Remove logo</Button> : null}
                  <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => { void onLogo(e.target.files?.[0]); e.target.value = ""; }} />
                </div>
                <p className="text-xs text-muted-foreground">PNG, JPG, WebP or SVG up to 5 MB. It is resized and stored with the design. With a logo, error correction is set to the highest level automatically.</p>
                {d.style.logo.src ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Slider label="Logo size" value={Math.round(d.style.logo.size * 100)} min={10} max={40} format={(v) => `${v}%`} onChange={(v) => setLogo({ size: v / 100 }, "lsize")} testId="qr-logo-size" />
                    <Slider label="Padding" value={d.style.logo.padding} min={0} max={20} onChange={(v) => setLogo({ padding: v }, "lpad")} />
                    <Field label="Shape"><Segmented value={d.style.logo.shape} options={QR_LOGO_SHAPES} onChange={(v) => setLogo({ shape: v })} /></Field>
                    <div className="grid grid-cols-1 gap-2">
                      <label className="flex items-center justify-between text-sm font-medium">Background behind logo <Switch checked={!!d.style.logo.bg} onCheckedChange={(on) => setLogo({ bg: on ? "#FFFFFF" : null })} /></label>
                      {d.style.logo.bg ? <ColorField label="Logo background" value={d.style.logo.bg} onChange={(v) => setLogo({ bg: v }, "lbg")} /> : null}
                    </div>
                  </div>
                ) : null}
              </TabsContent>

              <TabsContent value="frame" className="mt-4 space-y-5">
                <Field label="Frame"><Segmented value={d.style.frame.style} options={QR_FRAME_STYLES} onChange={(v) => setFrame({ style: v })} testId="qr-frame" /></Field>
                {d.style.frame.style !== "none" ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <ColorField label="Frame colour" value={d.style.frame.color} onChange={(v) => setFrame({ color: v }, "fc")} />
                    {d.style.frame.style === "badge" || d.style.frame.style === "ticket" ? (
                      <>
                        <Field label="Label"><Input value={d.style.frame.text} onChange={(e) => setFrame({ text: e.target.value.slice(0, 32) }, "ft")} maxLength={32} data-testid="qr-frame-text" /></Field>
                        <ColorField label="Label colour" value={d.style.frame.textColor} onChange={(v) => setFrame({ textColor: v }, "ftc")} />
                      </>
                    ) : null}
                  </div>
                ) : null}
              </TabsContent>

              <TabsContent value="saved" className="mt-4">
                {saved === null ? (
                  <div className="skeleton-shimmer h-40 rounded-xl bg-muted" />
                ) : saved.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No saved QR codes yet. Design one and press Save.</p>
                ) : (
                  <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="qr-saved-list">
                    {saved.map((s) => (
                      <li key={s.id} className={cn("rounded-xl border p-3", d.designId === s.id ? "border-primary" : "border-border")}>
                        <QrPreview payload={s.payload} style={qrStyleSchema.parse(s.style)} size={240} showStatus={false} alt={s.name} />
                        <p className="mt-2 truncate text-sm font-semibold">{s.name}</p>
                        <p className="text-xs text-muted-foreground">{QR_TYPES.find((x) => x.type === s.type)?.label}{s.updatedAtMs ? ` · ${new Date(s.updatedAtMs).toLocaleDateString()}` : ""}</p>
                        <div className="mt-2 flex gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => open(s)}><FolderOpenIcon /> Open</Button>
                          <Button size="sm" variant="ghost" onClick={() => void remove(s)} aria-label={`Delete ${s.name}`}><Trash2Icon /></Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card>
            <CardContent className="p-4 sm:p-5">
              <QrPreview payload={blocking ? null : result.payload} style={d.style} onScan={setScan} />
              {warnings.length ? (
                <ul className="mt-3 space-y-1.5 text-xs" data-testid="qr-warnings">
                  {warnings.map((w) => <li key={w.message} className={w.level === "error" ? "text-destructive" : "text-warning-foreground"}>{w.level === "error" ? "✕" : "!"} {w.message}</li>)}
                </ul>
              ) : null}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Select value={format} onValueChange={(v) => setFormat(v as QrExportFormat)}>
                  <SelectTrigger aria-label="Format" data-testid="qr-format"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="png">PNG</SelectItem>
                    <SelectItem value="jpg">JPG</SelectItem>
                    <SelectItem value="svg">SVG (vector)</SelectItem>
                    <SelectItem value="pdf">PDF (print)</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={String(exportSize)} onValueChange={(v) => setExportSize(Number(v))} disabled={format === "svg"}>
                  <SelectTrigger aria-label="Size"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="512">512 px — web</SelectItem>
                    <SelectItem value="1024">1024 px</SelectItem>
                    <SelectItem value="2048">2048 px — print</SelectItem>
                    <SelectItem value="4096">4096 px — large print</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button className="mt-2 w-full" onClick={() => void doExport()} disabled={!canExport || busy === "export"} data-testid="qr-download">
                {busy === "export" ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />} Download {format.toUpperCase()}
              </Button>
              {!canExport && result.payload ? <p className="mt-2 text-center text-xs text-muted-foreground">Download is enabled once the code passes the scan check.</p> : null}
              <Button variant="outline" className="mt-2 w-full" onClick={() => void applyToProfile()} disabled={busy !== null || blocking} data-testid="qr-apply-profile">
                {busy === "apply" ? <Loader2Icon className="animate-spin" /> : <UserRoundIcon />} Use this style on my profile card
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </PortalPage>
  );
}
