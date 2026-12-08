import { qrStyleSchema, type QrStyle } from "@lsc/validation";

/** Ready-made QR looks. Each one was checked by the scan test (scripts/qr-scan-check.mjs). */
export interface QrStylePreset {
  id: string;
  name: string;
  style: QrStyle;
}

const p = (id: string, name: string, s: Record<string, unknown>): QrStylePreset => ({ id, name, style: qrStyleSchema.parse(s) });

export const QR_STYLE_PRESETS: QrStylePreset[] = [
  p("brand", "LAPTOPREFIX", { dotType: "rounded", cornerSquareType: "extra-rounded", cornerDotType: "dot", fg: "#0B2E83", cornerColor: "#C2410C", logo: { src: "/brand/mark.webp", shape: "circle", size: 0.24 }, frame: { style: "badge", color: "#0B2E83", text: "Scan me", textColor: "#FFFFFF" } }),
  p("classic", "Classic", { dotType: "square", cornerSquareType: "square", cornerDotType: "square", fg: "#111827", ecc: "M" }),
  p("ocean", "Ocean gradient", { dotType: "rounded", cornerSquareType: "extra-rounded", cornerDotType: "dot", fg: "#0B2E83", fg2: "#0369A1", gradientType: "linear", gradientRotation: 45 }),
  p("dots", "Soft dots", { dotType: "dots", cornerSquareType: "dot", cornerDotType: "dot", fg: "#1F2937" }),
  p("violet", "Violet", { dotType: "classy-rounded", cornerSquareType: "extra-rounded", cornerDotType: "dot", fg: "#4C1D95", fg2: "#7C3AED", gradientType: "radial" }),
  p("sunset", "Sunset", { dotType: "extra-rounded", cornerSquareType: "extra-rounded", cornerDotType: "dot", fg: "#9A3412", fg2: "#BE123C", gradientRotation: 135, frame: { style: "rounded", color: "#9A3412" } }),
  p("gold", "Elegant gold", { dotType: "classy", cornerSquareType: "classy", cornerDotType: "classy", fg: "#5B4214", bg: "#FFFBEB", frame: { style: "simple", color: "#5B4214" } }),
  p("mono", "Minimal mono", { dotType: "rounded", cornerSquareType: "rounded", cornerDotType: "rounded", fg: "#000000", quietZone: 2 }),
  p("ticket", "Event ticket", { dotType: "rounded", cornerSquareType: "extra-rounded", cornerDotType: "dot", fg: "#111827", frame: { style: "ticket", color: "#111827", text: "Event pass", textColor: "#FFFFFF" } }),
];

export const DEFAULT_QR_STYLE: QrStyle = QR_STYLE_PRESETS[0]!.style;
