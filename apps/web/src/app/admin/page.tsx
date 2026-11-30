import { redirect } from "next/navigation";
import { ADMIN_HOME } from "@/config/navigation";

export default function AdminIndex() {
  redirect(ADMIN_HOME);
}
