import type { Metadata } from "next";
import { AdminInvitations } from "@/features/admin/invitations";

export const metadata: Metadata = {
  title: "Invitations",
  robots: { index: false },
};

export default function AdminInvitationsPage() {
  return <AdminInvitations />;
}
