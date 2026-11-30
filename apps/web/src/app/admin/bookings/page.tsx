import { Suspense } from "react";
import { AdminBookings } from "@/features/admin/operations";

export default function Page() {
  return (
    <Suspense>
      <AdminBookings />
    </Suspense>
  );
}
