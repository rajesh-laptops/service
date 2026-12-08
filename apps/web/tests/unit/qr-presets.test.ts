import { it, expect } from "vitest";
import { QR_STYLE_PRESETS } from "@/features/qr/presets";
it("no template is blocked by the contrast rules", async () => {
  // designWarnings is DOM-free
  const { designWarnings } = await import("@/features/qr/render");
  for (const p of QR_STYLE_PRESETS) expect(designWarnings(p.style).filter((w) => w.level === "error"), p.id).toEqual([]);
});
