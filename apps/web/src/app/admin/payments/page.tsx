import { Suspense } from "react";
import { AdminPayments } from "@/features/admin/business";

export default function Page() {
  return (
    <Suspense>
      <AdminPayments />
    </Suspense>
  );
}
