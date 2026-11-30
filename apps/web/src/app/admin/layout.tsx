import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layouts/app-shell";
import { SIDEBAR_COOKIE } from "@/config/shell";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const store = await cookies();
  const initialCollapsed = store.get(SIDEBAR_COOKIE)?.value === "1";
  return <AppShell initialCollapsed={initialCollapsed}>{children}</AppShell>;
}
