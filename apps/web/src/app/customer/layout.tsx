import type { ReactNode } from "react";
import { PortalLayout } from "@/components/portal/portal-layout";

export const dynamic = "force-dynamic";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <PortalLayout portal="customer" roles={["customer"]} path="/customer">
      {children}
    </PortalLayout>
  );
}
