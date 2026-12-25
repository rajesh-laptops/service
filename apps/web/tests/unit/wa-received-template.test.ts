/** "Laptop received" WhatsApp message — owner's wording with service charges and approval note. */
import { DEFAULT_WA_TEMPLATES, effectiveWaTemplate, OUTDATED_WA_TEMPLATES, renderWaTemplate, WA_FALLBACKS } from "@lsc/business-rules";
import { describe, expect, it } from "vitest";

describe("received template", () => {
  it("fills every detail and keeps the service charges notice", () => {
    const msg = renderWaTemplate(DEFAULT_WA_TEMPLATES.received, {
      ...WA_FALLBACKS,
      customerName: "TEST – Claude – delete me",
      repairId: "RLR-129",
      laptop: "Dell Latitude 5290",
      problem: "Keyboard not working",
      estimate: "₹2,500",
      trackingLink: "https://laptoprefix.in/track?id=RLR-129",
      shopAddress: "Ground Floor, Sai Shikara Plaza, Vemulawada Road, Beside Jafri Masjid Lane, Near Geetha Bhavan, Mukarampura, Karimnagar – 505001",
    });
    // Short notice first, then the message.
    expect(msg.startsWith("*Laptop Service Charges*\n\n• Basic Inspection & Estimation: ₹1,500 (without repair approval).\n• Detailed Diagnosis: ₹300 (if the customer declines repair after diagnosis).\n\n*Customer approval is mandatory before proceeding with any service.*\n\nDear TEST")).toBe(true);
    for (const part of [
      "Dear TEST – Claude – delete me,",
      "We have successfully received your laptop for service.",
      "• Repair ID: RLR-129",
      "• Laptop: Dell Latitude 5290",
      "• Problem: Keyboard not working",
      "• Estimated Amount: ₹2,500",
      "• Status: Received",
      "• Basic Inspection & Estimation: ₹1,500",
      "• Detailed Diagnosis: ₹300 (if repair is declined).",
      "Customer approval is mandatory before proceeding with any repair or chargeable service.",
      "https://laptoprefix.in/track?id=RLR-129",
      "📞 +91 91824 57516",
      "Karimnagar – 505001",
      "⭐ Share your feedback: https://g.page/r/CXcojrqoYpdZEAE/review",
    ]) expect(msg).toContain(part);
    expect(msg).not.toContain("₹₹");
    expect(msg).not.toMatch(/\{\w+\}/); // nothing left unfilled
  });

  it("an untouched old built-in wording saved in Settings switches to the new message; a real edit is kept", () => {
    for (const old of OUTDATED_WA_TEMPLATES.received!) expect(effectiveWaTemplate("received", old)).toBe(DEFAULT_WA_TEMPLATES.received);
    expect(effectiveWaTemplate("received", `${OUTDATED_WA_TEMPLATES.received![0]}  \n`)).toBe(DEFAULT_WA_TEMPLATES.received);
    expect(effectiveWaTemplate("received", "Namaste {customerName}, ID {repairId}")).toBe("Namaste {customerName}, ID {repairId}");
    expect(effectiveWaTemplate("received", "")).toBe(DEFAULT_WA_TEMPLATES.received);
    expect(DEFAULT_WA_TEMPLATES.received.length).toBeLessThanOrEqual(1500);
  });
});
