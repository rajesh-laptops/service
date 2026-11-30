import { Suspense } from "react";
import { AdminDealers } from "@/features/admin/people";

export default function Page() {
  return (
    <Suspense>
      <AdminDealers />
    </Suspense>
  );
}
