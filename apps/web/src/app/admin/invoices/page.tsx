import { Suspense } from "react";
import { AdminInvoices } from "@/features/admin/business";

export default function Page() {
  return (
    <Suspense>
      <AdminInvoices />
    </Suspense>
  );
}
