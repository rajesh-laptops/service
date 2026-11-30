import type { AccountStatus } from "@lsc/constants";
import type { Dealer } from "@lsc/shared-types";

export interface DealerFilters {
  query: string;
  statuses: AccountStatus[];
}

export const EMPTY_DEALER_FILTERS: DealerFilters = { query: "", statuses: [] };

export function filterDealers(dealers: readonly Dealer[], f: DealerFilters): Dealer[] {
  const q = f.query.trim().toLowerCase();
  return dealers.filter((d) => {
    if (f.statuses.length && !f.statuses.includes(d.status)) return false;
    if (!q) return true;
    return `${d.businessName} ${d.ownerName} ${d.phone} ${d.city}`.toLowerCase().includes(q);
  });
}
