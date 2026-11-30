import type { ServiceJobStatus } from "@lsc/constants";
import type { ServiceJob } from "@lsc/shared-types";
import { toBusinessDateKey } from "@/lib/utils/format";

export interface ServiceJobFilters {
  query: string;
  statuses: ServiceJobStatus[];
  from: string; // YYYY-MM-DD (business date), inclusive
  to: string;
}

export const EMPTY_SERVICE_FILTERS: ServiceJobFilters = {
  query: "",
  statuses: [],
  from: "",
  to: "",
};

export function inDateRange(iso: string, from: string, to: string): boolean {
  if (!from && !to) return true;
  const key = toBusinessDateKey(iso);
  if (from && key < from) return false;
  if (to && key > to) return false;
  return true;
}

export function filterServiceJobs(jobs: readonly ServiceJob[], f: ServiceJobFilters): ServiceJob[] {
  const q = f.query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  return jobs.filter((job) => {
    if (f.statuses.length > 0 && !f.statuses.includes(job.status)) return false;
    if (!inDateRange(job.registeredAt, f.from, f.to)) return false;
    if (!q) return true;
    const haystack =
      `${job.displayId} ${job.customerName} ${job.laptop.brand} ${job.laptop.model} ${job.problem}`.toLowerCase();
    return haystack.includes(q) || (qDigits.length >= 3 && job.customerPhone.includes(qDigits));
  });
}

export function isServiceFilterActive(f: ServiceJobFilters): boolean {
  return f.query !== "" || f.statuses.length > 0 || f.from !== "" || f.to !== "";
}
