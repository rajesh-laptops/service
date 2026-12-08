import { Suspense } from "react";
import { InvoiceHistory } from "@/features/invoices/invoices";

export default function Page() {
  return (
    <Suspense>
      <InvoiceHistory newHref="/staff/invoices/new" />
    </Suspense>
  );
}
