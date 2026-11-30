import type { AccountStatus, StaffRole } from "@lsc/constants";
import type { StaffMember } from "@lsc/shared-types";

export interface StaffFilters {
  query: string;
  roles: StaffRole[];
  statuses: AccountStatus[];
}

export const EMPTY_STAFF_FILTERS: StaffFilters = { query: "", roles: [], statuses: [] };

export function filterStaff(staff: readonly StaffMember[], f: StaffFilters): StaffMember[] {
  const q = f.query.trim().toLowerCase();
  return staff.filter((s) => {
    if (f.roles.length && !f.roles.includes(s.staffRole)) return false;
    if (f.statuses.length && !f.statuses.includes(s.status)) return false;
    if (!q) return true;
    return `${s.name} ${s.displayId} ${s.phone} ${s.email ?? ""}`.toLowerCase().includes(q);
  });
}
