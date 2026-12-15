import { Suspense } from "react";
import { AdminInvoicesHub } from "@/features/invoices/admin-hub";

/** Staff: the same invoice module as admin (sales + repair invoices), limited by permissions. */
export default function Page() {
  return (
    <Suspense>
      <AdminInvoicesHub base="/staff" />
    </Suspense>
  );
}
