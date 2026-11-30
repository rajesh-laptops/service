import { Suspense } from "react";
import { AdminAttendance } from "@/features/admin/people";

export default function Page() {
  return (
    <Suspense>
      <AdminAttendance />
    </Suspense>
  );
}
