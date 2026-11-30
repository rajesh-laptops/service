import { Suspense } from "react";
import { AdminRefurbished } from "@/features/admin/refurbished";

export default function Page() {
  return (
    <Suspense>
      <AdminRefurbished />
    </Suspense>
  );
}
