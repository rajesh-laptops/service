import { Suspense } from "react";
import { DealerSubmit } from "@/features/dealer/portal";

export default function Page() {
  return (
    <Suspense>
      <DealerSubmit />
    </Suspense>
  );
}
