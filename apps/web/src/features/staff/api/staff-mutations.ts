import type { StaffInput } from "@lsc/validation";
import { apiRequest } from "@/lib/api/client";

/** Staff accounts include login credentials, so creation is Admin-only and server-side. */
export function createStaffMember(input: StaffInput) {
  return apiRequest<{ id: string }>("/api/staff", { method: "POST", json: input });
}
