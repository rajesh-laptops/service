import { Suspense } from "react";
import { InvoiceBuilderPage } from "@/features/invoices/invoices";

export default function Page() {
  return (
    <Suspense>
      <InvoiceBuilderPage historyHref="/staff/invoices" />
    </Suspense>
  );
}
