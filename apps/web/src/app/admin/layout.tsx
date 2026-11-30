import type { ReactNode } from "react";
import { PortalLayout } from "@/components/portal/portal-layout";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <PortalLayout portal="admin" roles={["admin", "staff"]} path="/admin">
      {children}
    </PortalLayout>
  );
}
