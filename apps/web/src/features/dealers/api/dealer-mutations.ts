import type { DealerInput } from "@lsc/validation";
import { apiRequest } from "@/lib/api/client";

export function createDealer(input: DealerInput) {
  return apiRequest<{ id: string }>("/api/dealers", { method: "POST", json: input });
}
