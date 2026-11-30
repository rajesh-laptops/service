import { Suspense } from "react";
import { StaffJobs } from "@/features/staff/portal";

export default function Page() {
  return (
    <Suspense>
      <StaffJobs queue="diagnosis" />
    </Suspense>
  );
}
