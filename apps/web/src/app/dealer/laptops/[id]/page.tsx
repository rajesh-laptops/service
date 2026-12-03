import { DealerLaptopDetail } from "@/features/sales/dealer";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DealerLaptopDetail productId={id} />;
}
