import { permanentRedirect } from "next/navigation";

/** Reviews live in one place: the Google reviews section on the home page. Old links land there. */
export default function ReviewsPage() {
  permanentRedirect("/#google-reviews");
}
