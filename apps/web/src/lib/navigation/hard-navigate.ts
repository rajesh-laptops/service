/**
 * Full page navigation (not client-side routing). Used when the destination must load
 * with its own response headers, e.g. entering a work area after login so it gets the
 * camera/microphone Permissions-Policy that customer pages deliberately do not have.
 */
export function hardNavigate(url: string): void {
  window.location.replace(url);
}
