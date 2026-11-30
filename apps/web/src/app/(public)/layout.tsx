import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "@/features/public/site-chrome";
import { loadPublicProfile } from "@/lib/public/profile";

export default async function PublicLayout({ children }: { children: ReactNode }) {
  const profile = await loadPublicProfile();
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter profile={profile} />
    </div>
  );
}
