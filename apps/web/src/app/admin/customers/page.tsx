import { Suspense } from "react";
import { AdminCustomers } from "@/features/admin/operations";

export default function Page() {
  return (
    <Suspense>
      <AdminCustomers />
    </Suspense>
  );
}
