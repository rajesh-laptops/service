import { Suspense } from "react";
import { CustomerInvoices } from "@/features/customer/portal";

export default function Page() {
  return (
    <Suspense>
      <CustomerInvoices />
    </Suspense>
  );
}
