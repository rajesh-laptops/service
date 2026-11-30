import { Suspense } from "react";
import { AdminInbox } from "@/features/admin/whatsapp";

export default function Page() {
  return (
    <Suspense>
      <AdminInbox />
    </Suspense>
  );
}
