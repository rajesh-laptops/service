import type { CustomerInput } from "@lsc/validation";
import { apiRequest } from "@/lib/api/client";

/** Privileged writes go through the server (validated + authorized), never directly to Firestore. */
export function createCustomer(input: CustomerInput) {
  return apiRequest<{ id: string }>("/api/customers", { method: "POST", json: input });
}
