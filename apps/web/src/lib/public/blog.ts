import "server-only";
import { getPublishedPost, isAdminConfigured, listPublishedPosts, type PublicBlogPost } from "@lsc/server";
import { createLogger } from "@/lib/logging";
import { getOrFetchPublic } from "./cache";

const log = createLogger("public-blog");

/** Published posts (memory-cached with SWR; cleared when a post is saved, published or deleted). */
export async function loadBlogPosts(): Promise<{ posts: PublicBlogPost[]; failed: boolean }> {
  if (!isAdminConfigured()) return { posts: [], failed: false };
  try {
    return {
      posts: await getOrFetchPublic("public:blog", () => listPublishedPosts(), {
        ttlMs: 120_000,
        staleMs: 600_000,
        timeoutMs: 5_000,
      }),
      failed: false,
    };
  } catch (error) {
    log.warn("blog.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return { posts: [], failed: true };
  }
}

/** One published post, memory-cached with SWR and cleared immediately when edited/unpublished. */
export async function loadBlogPost(slug: string): Promise<PublicBlogPost | null> {
  if (!isAdminConfigured() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 90) return null;
  try {
    return await getOrFetchPublic(`public:blog:${slug}`, () => getPublishedPost(slug), {
      ttlMs: 120_000,
      staleMs: 600_000,
      timeoutMs: 4_000,
    });
  } catch (error) {
    log.warn("blog.detail_load_failed", { slug, error: error instanceof Error ? error.message : String(error) });
    return null;
  }
}
