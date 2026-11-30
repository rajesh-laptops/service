import { Suspense } from "react";
import { CustomerPayments } from "@/features/customer/portal";

export default function Page() {
  return (
    <Suspense>
      <CustomerPayments />
    </Suspense>
  );
}
