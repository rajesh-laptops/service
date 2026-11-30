import { redirect } from "next/navigation";
import { RegisterStaff } from "@/features/admin/register-staff";
import { getSession } from "@/lib/session/server";

/** Only administrators may register staff (the server command enforces this as well). */
export default async function Page() {
  const s = await getSession();
  if (s.kind !== "ok" || s.caller.role !== "admin") redirect("/admin/staff");
  return <RegisterStaff />;
}
