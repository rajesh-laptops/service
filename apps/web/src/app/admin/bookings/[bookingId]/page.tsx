import { AdminBookingDetail } from "@/features/admin/operations";

export default async function Page({ params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;
  return <AdminBookingDetail bookingId={bookingId} />;
}
