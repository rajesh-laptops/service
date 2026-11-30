import { Suspense } from "react";
import { AdminInventory } from "@/features/admin/business";

export default function Page() {
  return (
    <Suspense>
      <AdminInventory />
    </Suspense>
  );
}
