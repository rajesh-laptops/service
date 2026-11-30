import { Suspense } from "react";
import { CustomerDashboard } from "@/features/customer/portal";

export default function Page() {
  return (
    <Suspense>
      <CustomerDashboard />
    </Suspense>
  );
}
