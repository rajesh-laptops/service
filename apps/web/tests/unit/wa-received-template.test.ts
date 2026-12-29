/** "Laptop received" WhatsApp message — owner's wording with service charges and approval note. */
import { DEFAULT_WA_TEMPLATES, effectiveWaTemplate, hasServiceNote, OUTDATED_WA_TEMPLATES, renderWaTemplate, SERVICE_CHARGES_NOTE, stripServiceNote, WA_FALLBACKS, WA_SERVICE_NOTE_DEFAULT, withServiceNote } from "@lsc/business-rules";
import { describe, expect, it } from "vitest";

describe("received template", () => {
  it("fills every detail and keeps the service charges notice", () => {
    const msg = withServiceNote(renderWaTemplate(DEFAULT_WA_TEMPLATES.received, {
      ...WA_FALLBACKS,
      customerName: "TEST – Claude – delete me",
      repairId: "RLR-129",
      laptop: "Dell Latitude 5290",
      problem: "Keyboard not working",
      estimate: "₹2,500",
      trackingLink: "https://laptoprefix.in/track?id=RLR-129",
      shopAddress: "Ground Floor, Sai Shikara Plaza, Vemulawada Road, Beside Jafri Masjid Lane, Near Geetha Bhavan, Mukarampura, Karimnagar – 505001",
    }), true);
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

  it("service charges note: on by default for received and estimate, added once, removable", () => {
    expect([...WA_SERVICE_NOTE_DEFAULT]).toEqual(["received", "estimate"]);
    expect(hasServiceNote(DEFAULT_WA_TEMPLATES.received)).toBe(false); // the note is the option, not the template
    const body = "Dear TEST,\nYour laptop is ready.";
    const on = withServiceNote(body, true);
    expect(on).toBe(`${SERVICE_CHARGES_NOTE}\n\n${body}`);
    expect(withServiceNote(on, true)).toBe(on); // never twice
    expect(withServiceNote(on, false)).toBe(body);
    expect(stripServiceNote(body)).toBe(body);
    // The 26 Dec saved copy (note inside the template) switches to the new template — with the
    // option on, the customer gets exactly the same message as before.
    const dec26 = OUTDATED_WA_TEMPLATES.received!.find((t) => t.startsWith("*Laptop Service Charges*"))!;
    expect(effectiveWaTemplate("received", dec26)).toBe(DEFAULT_WA_TEMPLATES.received);
    expect(withServiceNote(DEFAULT_WA_TEMPLATES.received, true)).toBe(dec26);
  });
});
