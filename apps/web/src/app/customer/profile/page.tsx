import { Suspense } from "react";
import { CustomerProfilePage } from "@/features/customer/portal";

export default function Page() {
  return (
    <Suspense>
      <CustomerProfilePage />
    </Suspense>
  );
}
