import { Suspense } from "react";
import { DealerProfilePage } from "@/features/dealer/portal";

export default function Page() {
  return (
    <Suspense>
      <DealerProfilePage />
    </Suspense>
  );
}
