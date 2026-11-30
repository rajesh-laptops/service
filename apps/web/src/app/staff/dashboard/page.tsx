import { Suspense } from "react";
import { StaffDashboard } from "@/features/staff/portal";

export default function Page() {
  return (
    <Suspense>
      <StaffDashboard />
    </Suspense>
  );
}
