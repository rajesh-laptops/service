import { Suspense } from "react";
import { AdminUsers } from "@/features/admin/people";

export default function Page() {
  return (
    <Suspense>
      <AdminUsers />
    </Suspense>
  );
}
