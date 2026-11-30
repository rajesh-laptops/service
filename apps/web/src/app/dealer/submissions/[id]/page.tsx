import { DealerSubmissionDetail } from "@/features/dealer/portal";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DealerSubmissionDetail submissionId={id} />;
}
