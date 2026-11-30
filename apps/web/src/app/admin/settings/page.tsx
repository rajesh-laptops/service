import { Suspense } from "react";
import { AdminSettings } from "@/features/admin/business";

export default function Page() {
  return (
    <Suspense>
      <AdminSettings />
    </Suspense>
  );
}
