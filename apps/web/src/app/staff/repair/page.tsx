import { Suspense } from "react";
import { StaffJobs } from "@/features/staff/portal";

/** "Repair a Laptop": the staff member's open jobs, with search and status filters. */
export default function Page() {
  return (
    <Suspense>
      <StaffJobs queue="active" />
    </Suspense>
  );
}
