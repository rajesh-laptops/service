import { JobWorkspace } from "@/features/services/job-workspace";

export default async function Page({ params }: { params: Promise<{ serviceId: string }> }) {
  const { serviceId } = await params;
  return <JobWorkspace serviceId={serviceId} backHref="/admin/services" />;
}
