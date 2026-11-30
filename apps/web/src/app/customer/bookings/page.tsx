import { Suspense } from "react";
import { CustomerBookings } from "@/features/customer/portal";

export default function Page() {
  return (
    <Suspense>
      <CustomerBookings />
    </Suspense>
  );
}
