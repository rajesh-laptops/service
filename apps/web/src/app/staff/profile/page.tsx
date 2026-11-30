import { Suspense } from "react";
import { SelfProfile } from "@/features/staff/portal";

export default function Page() {
  return (
    <Suspense>
      <SelfProfile />
    </Suspense>
  );
}
