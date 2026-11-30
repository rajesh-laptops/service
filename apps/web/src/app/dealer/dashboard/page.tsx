import { Suspense } from "react";
import { DealerDashboard } from "@/features/dealer/portal";

export default function Page() {
  return (
    <Suspense>
      <DealerDashboard />
    </Suspense>
  );
}
