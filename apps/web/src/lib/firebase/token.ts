/**
 * Signed-in user's ID token without pulling Firebase into the first page load: the Firebase SDK is
 * downloaded on first use (portal pages start it right away; public pages after they've rendered).
 */
export async function currentIdToken(force = false): Promise<string | null> {
  const { currentIdToken: get } = await import("./client");
  return get(force);
}
