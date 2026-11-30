import { Suspense } from "react";
import { AdminStaff } from "@/features/admin/people";

export default function Page() {
  return (
    <Suspense>
      <AdminStaff />
    </Suspense>
  );
}
