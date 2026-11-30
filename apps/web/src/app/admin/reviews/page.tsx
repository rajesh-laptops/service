import { Suspense } from "react";
import { AdminReviews } from "@/features/admin/reviews";

export default function Page() {
  return (
    <Suspense>
      <AdminReviews />
    </Suspense>
  );
}
