// Bundled by render.mjs into a single browser script for offline frame capture.
import { startLaptopIntro } from "./scene";

declare global {
  interface Window {
    __intro?: { renderAt: (t: number) => void };
    __startIntro: (pixelRatio: number) => void;
  }
}

window.__startIntro = (pixelRatio: number) => {
  const stage = document.getElementById("stage") as HTMLElement;
  const labels = document.getElementById("labels") as HTMLElement;
  window.__intro = startLaptopIntro(stage, labels, { manual: true, startPaused: true, pixelRatio }) as never;
};
