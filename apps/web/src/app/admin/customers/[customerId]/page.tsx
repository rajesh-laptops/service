import { AdminCustomerDetail } from "@/features/admin/operations";

export default async function Page({ params }: { params: Promise<{ customerId: string }> }) {
  const { customerId } = await params;
  return <AdminCustomerDetail customerId={customerId} />;
}
