import { describe, expect, it } from "vitest";
import { explainGoogleError } from "../../../../packages/server/src/reviews/gbp";

describe("Google Business Profile error messages", () => {
  it("explains a project that Google has not approved yet (quota 0) instead of 'try again later'", () => {
    const body = JSON.stringify({ error: { code: 429, message: "Quota exceeded for quota metric 'Requests' and limit 'Requests per minute' of service 'mybusinessaccountmanagement.googleapis.com' for consumer 'project_number:546136944423'.", status: "RESOURCE_EXHAUSTED", details: [{ metadata: { quota_limit_value: "0" } }] } });
    const msg = explainGoogleError(429, body);
    expect(msg).toMatch(/not approved/i);
    expect(msg).not.toMatch(/quota|Cloud|API/);
  });

  it("explains a disabled API", () => {
    const body = JSON.stringify({ error: { code: 403, message: "My Business Account Management API has not been used in project 546136944423 before or it is disabled.", status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } });
    expect(explainGoogleError(403, body)).toMatch(/not switched on/i);
  });

  it("keeps the plain quota message for a real temporary limit", () => {
    expect(explainGoogleError(429, JSON.stringify({ error: { message: "Too many requests", status: "RESOURCE_EXHAUSTED" } }))).toBe("Google is busy right now. Please try again in a few minutes.");
  });
});
