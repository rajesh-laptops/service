import { Suspense } from "react";
import { AdminReports } from "@/features/admin/business";

export default function Page() {
  return (
    <Suspense>
      <AdminReports />
    </Suspense>
  );
}
