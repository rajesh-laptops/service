import { Suspense } from "react";
import { AdminDashboard } from "@/features/admin/dashboard";

export default function Page() {
  return (
    <Suspense>
      <AdminDashboard />
    </Suspense>
  );
}
