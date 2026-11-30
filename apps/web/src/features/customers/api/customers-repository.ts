import type { Customer, ServiceJob } from "@lsc/shared-types";
import { getDemoData } from "@/features/demo/data";
import type { DataSource } from "@/lib/data/source";

/**
 * Customers repository. Contact details are private: in Phase 2 reads go through Firestore
 * rules that allow only Admin and authorized staff (see firebase/firestore.rules).
 */
export async function listCustomers(source: DataSource): Promise<Customer[]> {
  if (source === "demo") return getDemoData().customers;
  return [];
}

export async function getCustomer(source: DataSource, id: string): Promise<Customer | null> {
  if (source === "demo") return getDemoData().customers.find((c) => c.id === id) ?? null;
  return null;
}

export async function listCustomerServiceJobs(
  source: DataSource,
  customerId: string,
): Promise<ServiceJob[]> {
  if (source === "demo")
    return getDemoData().serviceJobs.filter((j) => j.customerId === customerId);
  return [];
}
