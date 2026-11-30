import { Suspense } from "react";
import { DealerLedger } from "@/features/dealer/portal";

export default function Page() {
  return (
    <Suspense>
      <DealerLedger type="SETTLEMENT" />
    </Suspense>
  );
}
