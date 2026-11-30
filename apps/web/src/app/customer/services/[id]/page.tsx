import { CustomerServiceDetail } from "@/features/customer/portal";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CustomerServiceDetail serviceId={id} />;
}
