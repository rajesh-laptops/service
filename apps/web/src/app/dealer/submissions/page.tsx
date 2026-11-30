import { Suspense } from "react";
import { DealerSubmissions } from "@/features/dealer/portal";

export default function Page() {
  return (
    <Suspense>
      <DealerSubmissions />
    </Suspense>
  );
}
