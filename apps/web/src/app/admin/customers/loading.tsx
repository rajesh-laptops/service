import { PageContainer } from "@/components/layouts/page-container";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";

export default function AdminLoading() {
  return (
    <PageContainer>
      <LoadingSkeleton variant="page" />
    </PageContainer>
  );
}
