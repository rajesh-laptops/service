import { Suspense } from "react";
import { AdminEstimates } from "@/features/admin/operations";

export default function Page() {
  return (
    <Suspense>
      <AdminEstimates />
    </Suspense>
  );
}
