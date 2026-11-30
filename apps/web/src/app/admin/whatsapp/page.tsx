import { Suspense } from "react";
import { AdminWhatsAppCenter } from "@/features/admin/whatsapp";

export default function Page() {
  return (
    <Suspense>
      <AdminWhatsAppCenter />
    </Suspense>
  );
}
