/** Public profile link. Shared by server pages (metadata) and browser components, so it must stay server-safe. */
export const PROFILE_ORIGIN = "https://laptoprefix.in";
export const profileUrl = (username: string) => `${PROFILE_ORIGIN}/${encodeURIComponent(username)}`;
