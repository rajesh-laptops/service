import { redirect } from "next/navigation";
import { ADMIN_HOME } from "@/config/navigation";

/**
 * Public root. Phase 1 focuses on the Admin application, so the root forwards there.
 * The public customer tracking page (Phase 5) will live in this route group.
 */
export default function PublicHome() {
  redirect(ADMIN_HOME);
}
