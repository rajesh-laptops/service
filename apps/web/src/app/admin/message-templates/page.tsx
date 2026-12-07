import { redirect } from "next/navigation";

/** Message templates now live on the WhatsApp (Click-to-Chat) page. */
export default function Page() {
  redirect("/admin/whatsapp");
}
