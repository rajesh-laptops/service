import type { ReactNode } from "react";
import { PageContainer } from "@/components/layouts/page-container";
import { WhatsAppHeader } from "@/features/whatsapp/components/whatsapp-header";
import { WhatsAppSectionNav } from "@/features/whatsapp/components/whatsapp-section-nav";

export default function WhatsAppLayout({ children }: { children: ReactNode }) {
  return (
    <PageContainer>
      <WhatsAppHeader />
      <WhatsAppSectionNav />
      <div>{children}</div>
    </PageContainer>
  );
}
