import { redirect } from "next/navigation";

/** "My jobs" was removed from the staff screens; old links open All repairs. */
export default function Page() {
  redirect("/staff/all-repairs");
}
