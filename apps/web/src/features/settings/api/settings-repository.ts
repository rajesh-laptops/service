import type { HealthStatus } from "@lsc/shared-types";
import type { BusinessProfileInput } from "@lsc/validation";
import { apiRequest } from "@/lib/api/client";

export function saveBusinessProfile(input: BusinessProfileInput) {
  return apiRequest<{ saved: true }>("/api/settings/business-profile", {
    method: "PUT",
    json: input,
  });
}

export function fetchHealth() {
  return apiRequest<HealthStatus>("/api/health");
}
