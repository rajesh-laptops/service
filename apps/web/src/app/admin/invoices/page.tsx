import { Suspense } from "react";
import { AdminInvoicesHub } from "@/features/invoices/admin-hub";

export default function Page() {
  return (
    <Suspense>
      <AdminInvoicesHub />
    </Suspense>
  );
}
