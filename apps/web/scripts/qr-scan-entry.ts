/* Browser entry for the QR scan check (bundled by scripts/qr-scan-check.mjs). */
import { qrStyleSchema, QR_CORNER_DOT_TYPES, QR_CORNER_SQUARE_TYPES, QR_DOT_TYPES, QR_FRAME_STYLES } from "@lsc/validation";
import { buildQrPayload, QR_TYPES } from "../src/features/qr/payload";
import { QR_STYLE_PRESETS } from "../src/features/qr/presets";
import { decodeQr, exportQr, renderQrCanvas, renderQrSvg } from "../src/features/qr/render";

const SAMPLE: Record<string, Record<string, string>> = {
  business: { url: "https://laptoprefix.in" },
  profile: { url: "https://laptoprefix.in/ravi-k" },
  social: { platform: "instagram", handle: "@laptoprefix" },
  website: { url: "laptoprefix.in/services?x=1&y=2" },
  whatsapp: { phone: "98765 43210", message: "Hi, my laptop won't turn on. Can you help?" },
  vcard: { firstName: "Ravi", lastName: "Kumar", org: "LAPTOPREFIX; Repairs", title: "Technician", phone: "9876543210", email: "ravi@example.com", website: "laptoprefix.in", address: "Road 1, Hyderabad", note: "Line 1\nLine 2" },
  wifi: { ssid: "Shop;WiFi:5G", encryption: "WPA", password: 'p@ss,word"\\1', hidden: "false" },
  email: { to: "hello@example.com", subject: "Repair quote", body: "Hello & welcome" },
  phone: { phone: "+91 98765 43210" },
  location: { lat: "17.385", lng: "78.4867" },
  payment: { upiId: "laptoprefix@okaxis", name: "LAPTOPREFIX", amount: "499.50", note: "Repair RLR-101" },
  event: { title: "Laptop clinic", start: "2026-12-24T10:00", end: "2026-12-24T13:00", location: "Shop, Hyderabad", description: "Free check-up" },
  app: { android: "https://play.google.com/store/apps/details?id=com.example", ios: "https://apps.apple.com/in/app/example/id123" },
  text: { text: "తెలుగు / हिन्दी / English — ✓ Unicode text" },
};

const LOGO = "data:image/png;base64," + (() => {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d")!; x.fillStyle = "#F47721"; x.fillRect(0, 0, 128, 128); x.fillStyle = "#fff"; x.font = "bold 80px sans-serif"; x.fillText("L", 36, 100);
  return c.toDataURL("image/png").split(",")[1];
})();

export async function run() {
  const results: { name: string; ok: boolean; detail?: string; image?: string }[] = [];
  const check = async (name: string, payload: string, styleIn: Record<string, unknown>) => {
    try {
      const style = qrStyleSchema.parse(styleIn);
      const canvas = await renderQrCanvas(payload, style, 640);
      const reads = await decodeQr(canvas);
      const ok = reads.includes(payload);
      results.push({ name, ok, ...(ok ? {} : { detail: `read: ${JSON.stringify(reads).slice(0, 80)}`, image: canvas.toDataURL("image/png") }) });
    } catch (e) {
      results.push({ name, ok: false, detail: String(e) });
    }
  };
  // 1) every content type with the default style
  for (const t of QR_TYPES) {
    const r = buildQrPayload(t.type, SAMPLE[t.type]!);
    if (!r.payload) { results.push({ name: `type:${t.type}`, ok: false, detail: r.error ?? "" }); continue; }
    await check(`type:${t.type}`, r.payload, {});
  }
  const url = "https://laptoprefix.in/ravi-k";
  // 2) every dot / corner style
  for (const d of QR_DOT_TYPES) await check(`dots:${d}`, url, { dotType: d });
  for (const c of QR_CORNER_SQUARE_TYPES) await check(`cornerSquare:${c}`, url, { cornerSquareType: c });
  for (const c of QR_CORNER_DOT_TYPES) await check(`cornerDot:${c}`, url, { cornerDotType: c });
  // 3) colours, gradients, transparency
  await check("gradient:linear", url, { fg: "#0B2E83", fg2: "#7C3AED", gradientType: "linear", gradientRotation: 90 });
  await check("gradient:radial", url, { fg: "#111827", fg2: "#0369A1", gradientType: "radial" });
  await check("cornerColor", url, { cornerColor: "#F47721" });
  await check("transparent", url, { transparent: true });
  await check("tinted-bg", url, { fg: "#1F2937", bg: "#FEF3C7" });
  // 4) error correction levels and margins
  for (const e of ["L", "M", "Q", "H"]) await check(`ecc:${e}`, url, { ecc: e });
  await check("quietZone:2", url, { quietZone: 2 });
  // 5) logos (every shape, max size) — ECC is forced to H
  for (const shape of ["none", "circle", "rounded", "square"]) await check(`logo:${shape}`, url, { logo: { src: LOGO, shape, size: 0.3 } });
  await check("logo:max-size-0.4", url, { logo: { src: LOGO, size: 0.4 } });
  await check("logo:brand-asset", url, { logo: { src: "/brand/mark.webp", size: 0.25 } });
  // 6) frames
  for (const f of QR_FRAME_STYLES) await check(`frame:${f}`, url, { frame: { style: f, color: "#0B2E83", text: "Scan me" } });
  // 6b) every ready-made template
  for (const preset of QR_STYLE_PRESETS) await check(`template:${preset.id}`, url, preset.style as unknown as Record<string, unknown>);
  // 7) everything at once on a long vCard
  await check("combo:vcard+gradient+logo+frame+classy", buildQrPayload("vcard", SAMPLE.vcard!).payload!, { dotType: "classy-rounded", cornerSquareType: "classy", fg: "#0B2E83", fg2: "#9333EA", logo: { src: LOGO, shape: "circle" }, frame: { style: "ticket", color: "#111827", text: "Save contact" } });
  // 8) exports produce real files
  const style = qrStyleSchema.parse({ frame: { style: "badge" }, logo: { src: LOGO } });
  const sizes: Record<string, number> = {};
  const files: Record<string, string> = {};
  for (const f of ["png", "jpg", "svg", "pdf"] as const) {
    const blob = await exportQr(url, style, f, 1200);
    sizes[f] = blob.size;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    files[f] = btoa(bin);
  }
  const svg = await renderQrSvg(url, style, 1200);
  const png = (await renderQrCanvas(url, style, 2400)).toDataURL("image/png");
  return { results, sizes, svgHead: svg.slice(0, 120), png, files };
}
(window as unknown as { qrScanRun: typeof run }).qrScanRun = run;
