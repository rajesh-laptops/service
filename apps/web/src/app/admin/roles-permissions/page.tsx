import { Suspense } from "react";
import { AdminRolesPermissions } from "@/features/admin/people";

export default function Page() {
  return (
    <Suspense>
      <AdminRolesPermissions />
    </Suspense>
  );
}
