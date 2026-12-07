import { preload } from "react-dom";
import { LaptopIntro } from "./laptop-intro";

/** Landing-page opening animation. The pre-paint gate lives in the root layout <head>. */
export function LandingIntro() {
  // Fetch the logo with top priority so the intro starts on it, not on an empty screen.
  preload("/brand/logo-intro.webp", { as: "image", fetchPriority: "high" });
  return <LaptopIntro />;
}
