/** Shown once per browser session. */
export const INTRO_SEEN_KEY = "lr-intro-seen";

/**
 * Runs in <head> before first paint: marks returning visitors so CSS hides the
 * overlay immediately (no flash of the intro while React hydrates).
 */
export const INTRO_GATE_SCRIPT = `try{if(sessionStorage.getItem("${INTRO_SEEN_KEY}")==="1")document.documentElement.classList.add("lr-intro-seen")}catch(_){}`;
