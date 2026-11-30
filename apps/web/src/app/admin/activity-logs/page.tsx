import { Suspense } from "react";
import { AdminActivityLogs } from "@/features/admin/business";

export default function Page() {
  return (
    <Suspense>
      <AdminActivityLogs />
    </Suspense>
  );
}
