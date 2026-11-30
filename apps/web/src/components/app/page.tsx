import type { ReactNode } from "react";
import { PageContainer } from "@/components/layouts/page-container";
import { PageHeader } from "@/components/layouts/page-header";

/** Standard portal page frame (title, description, contextual actions). */
export function PortalPage({ title, description, actions, children }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <PageContainer>
      <PageHeader title={title} description={description} actions={actions} />
      {children}
    </PageContainer>
  );
}
