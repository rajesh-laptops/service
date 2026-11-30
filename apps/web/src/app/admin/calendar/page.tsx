import { Suspense } from "react";
import { AdminCalendar } from "@/features/admin/operations";

export default function Page() {
  return (
    <Suspense>
      <AdminCalendar />
    </Suspense>
  );
}
