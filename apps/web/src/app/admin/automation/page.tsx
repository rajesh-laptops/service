import { Suspense } from "react";
import { AdminAutomation } from "@/features/admin/business";

export default function Page() {
  return (
    <Suspense>
      <AdminAutomation />
    </Suspense>
  );
}
