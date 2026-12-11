import "server-only";
import { PRODUCT_BRANDS, PRODUCT_CATEGORIES, PRODUCT_CONDITIONS, type ProductCategory } from "@lsc/constants";
import type { PublicProduct } from "@lsc/shared-types";
import { filterPublicProducts, getPublicProduct, isAdminConfigured, loadPublicProductSnapshot, type PublicProductPage } from "@lsc/server";
import { listPublicProductsSchema, PUBLIC_PRODUCT_SORTS } from "@lsc/validation";
import { createLogger } from "@/lib/logging";
import { getOrFetchPublic } from "./cache";

const log = createLogger("public-laptops");

/**
 * Catalogue snapshot: every approved + published + available listing. Cached briefly (20 s) to
 * keep page views cheap; detail pages always read the listing fresh, so a sold laptop shows as
 * sold immediately even if the grid has not refreshed yet.
 */
async function snapshot(): Promise<PublicProduct[]> {
  if (!isAdminConfigured()) return [];
  return getOrFetchPublic("public:laptops", () => loadPublicProductSnapshot(), {
    ttlMs: 30_000,
    staleMs: 180_000,
    timeoutMs: 5_000,
  });
}

export type CatalogueSearch = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const pick = <T extends string>(v: string | undefined, allowed: readonly T[]) => (v && (allowed as readonly string[]).includes(v) ? (v as T) : undefined);
const int = (v: string | undefined) => {
  const n = v ? Number(v.replace(/[,\s]/g, "")) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
};

/** Parse untrusted query-string filters; anything invalid is simply ignored. */
export function parseCatalogueQuery(sp: CatalogueSearch, category: ProductCategory | null) {
  const minRupees = int(one(sp.min));
  const maxRupees = int(one(sp.max));
  const raw = {
    q: one(sp.q)?.slice(0, 80),
    category: category ?? pick(one(sp.category), PRODUCT_CATEGORIES),
    brand: pick(one(sp.brand), PRODUCT_BRANDS),
    condition: pick(one(sp.condition), PRODUCT_CONDITIONS),
    minRamGb: int(one(sp.ram)) || undefined,
    minStorageGb: int(one(sp.storage)) || undefined,
    processor: one(sp.cpu)?.slice(0, 40),
    minPricePaise: minRupees !== undefined && minRupees <= 10_000_000 ? minRupees * 100 : undefined,
    maxPricePaise: maxRupees !== undefined && maxRupees > 0 && maxRupees <= 10_000_000 ? maxRupees * 100 : undefined,
    sort: pick(one(sp.sort), PUBLIC_PRODUCT_SORTS) ?? (one(sp.q) ? "relevant" : "latest"),
    page: Math.min(500, Math.max(1, int(one(sp.page)) ?? 1)),
    pageSize: 12,
  };
  const parsed = listPublicProductsSchema.safeParse(raw);
  return parsed.success ? parsed.data : listPublicProductsSchema.parse({ category: raw.category, page: 1 });
}

export async function loadCatalogue(sp: CatalogueSearch, category: ProductCategory | null): Promise<{ result: PublicProductPage; failed: boolean; hasAny: boolean }> {
  const query = parseCatalogueQuery(sp, category);
  try {
    const all = await snapshot();
    return { result: filterPublicProducts(all, query), failed: false, hasAny: all.some((p) => !category || p.category === category) };
  } catch (error) {
    log.warn("catalogue.load_failed", { error: error instanceof Error ? error.message : String(error) });
    return { result: { items: [], total: 0, page: 1, pageSize: 12, pageCount: 1 }, failed: true, hasAny: false };
  }
}

/** Cached read of one listing (invalidated on dealer/admin edits); null when not approved + published. */
export async function loadLaptop(slug: string) {
  if (!isAdminConfigured() || !/^[a-z0-9-]{3,140}$/.test(slug)) return null;
  try {
    return await getOrFetchPublic(`public:laptop:${slug}`, () => getPublicProduct(null, { slug }), {
      ttlMs: 30_000,
      staleMs: 120_000,
      timeoutMs: 4_000,
    });
  } catch (error) {
    log.warn("laptop.load_failed", { slug, error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}

/** Public, rules-authorised Firebase Storage URL for a listing photo. */
export function publicImageUrl(bucket: string | null | undefined, path: string | null | undefined): string | null {
  if (path && /^https:\/\//i.test(path)) return path;
  if (!bucket || !path) return null;
  return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(path)}?alt=media`;
}
