"use client";

import { ErrorState } from "@/components/feedback/error-state";
import { PageContainer } from "@/components/layouts/page-container";
import { Card } from "@/components/ui/card";

export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <PageContainer>
      <Card>
        <ErrorState onRetry={reset} reference={error.digest} />
      </Card>
    </PageContainer>
  );
}
