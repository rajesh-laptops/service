import { Suspense } from "react";
import { AdminServices } from "@/features/admin/operations";

export default function Page() {
  return (
    <Suspense>
      <AdminServices />
    </Suspense>
  );
}
