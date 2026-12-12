import { JobWorkspace } from "@/features/services/job-workspace";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <JobWorkspace serviceId={id} backHref="/staff/all-repairs" />;
}
