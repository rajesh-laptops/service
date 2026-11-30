import { Suspense } from "react";
import { AdminTemplates } from "@/features/admin/whatsapp";

export default function Page() {
  return (
    <Suspense>
      <AdminTemplates />
    </Suspense>
  );
}
