import { Suspense } from "react";
import { CustomerApprovals } from "@/features/customer/portal";

export default function Page() {
  return (
    <Suspense>
      <CustomerApprovals />
    </Suspense>
  );
}
