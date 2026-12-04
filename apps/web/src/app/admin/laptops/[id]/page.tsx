import { AdminLaptopReview } from "@/features/sales/admin";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminLaptopReview productId={id} />;
}
