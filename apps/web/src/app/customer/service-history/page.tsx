import { Suspense } from "react";
import { CustomerServices } from "@/features/customer/portal";

export default function Page() {
  return (
    <Suspense>
      <CustomerServices history />
    </Suspense>
  );
}
