import { Suspense } from "react";
import { RegisterLaptopPage } from "@/features/services/register-laptop";

export default function Page() {
  return (
    <Suspense>
      <RegisterLaptopPage basePath="/staff/job-details" backHref="/staff/repair" />
    </Suspense>
  );
}
