/** Server-safe (no "use client"): used by server pages (metadata, JSON-LD) and client components. */

/**
 * Saved photos are either full Firebase download links (current uploads) or bare storage paths
 * (older listings). Both become a working public URL; full links are never wrapped twice.
 */
export function refurbishedImageUrl(bucket: string | null, image: string | null | undefined): string | null {
  const trimmed = typeof image === "string" ? image.trim() : "";
  if (!trimmed) return null;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/")) return trimmed;
  return bucket ? `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(trimmed)}?alt=media` : null;
}
