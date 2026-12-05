import "server-only";
import { getPublishedPost, isAdminConfigured, listPublishedPosts, type PublicBlogPost } from "@lsc/server";
import { createLogger } from "@/lib/logging";
import { getOrFetchPublic } from "./cache";

const log = createLogger("public-blog");

/** Published posts (cached briefly; cleared when a post is saved, published or deleted). */
export async function loadBlogPosts(): Promise<{ posts: PublicBlogPost[]; failed: boolean }> {
  if (!isAdminConfigured()) return { posts: [], failed: false };
  try {
    return { posts: await getOrFetchPublic("public:blog", () => listPublishedPosts(), { ttlMs: 60_000, timeoutMs: 5_000 }), failed: false };
  } catch (error) {
    log.warn("blog.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return { posts: [], failed: true };
  }
}

/** One published post, read fresh so unpublishing takes effect immediately. */
export async function loadBlogPost(slug: string): Promise<PublicBlogPost | null> {
  if (!isAdminConfigured() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 90) return null;
  return getPublishedPost(slug);
}
