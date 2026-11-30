import type { Customer } from "@lsc/shared-types";

export interface CustomerFilters {
  name: string;
  mobile: string;
}

export const EMPTY_CUSTOMER_FILTERS: CustomerFilters = { name: "", mobile: "" };

export function filterCustomers(customers: readonly Customer[], f: CustomerFilters): Customer[] {
  const name = f.name.trim().toLowerCase();
  const mobile = f.mobile.replace(/\D/g, "");
  return customers.filter((c) => {
    if (name && !c.name.toLowerCase().includes(name)) return false;
    if (mobile && !c.phone.replace(/\D/g, "").includes(mobile)) return false;
    return true;
  });
}
