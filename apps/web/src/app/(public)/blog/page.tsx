import { BLOG_CATEGORIES, type BlogCategory } from "@lsc/constants";
import { NewspaperIcon, SearchIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { inputClassName } from "@/components/ui/input";
import { readingMinutes } from "@/features/blog/article";
import { PageHero, Section } from "@/features/public/section";
import { getServerTranslator } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import { loadBlogPosts } from "@/lib/public/blog";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/utils/format";

export const revalidate = 60;
const PAGE_SIZE = 9;

export const metadata: Metadata = {
  title: "Laptop Care & Repair Tips Blog — Karimnagar",
  description: "Practical laptop maintenance, troubleshooting and upgrade advice from the technicians at Rajesh Laptop Repairs, Karimnagar.",
  alternates: { canonical: "/blog" },
};

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "";

export default async function BlogPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const [{ t, locale }, { posts, failed }] = await Promise.all([getServerTranslator(), loadBlogPosts()]);
  const q = one(sp.q).slice(0, 80).toLowerCase();
  const category = (BLOG_CATEGORIES as readonly string[]).includes(one(sp.category)) ? (one(sp.category) as BlogCategory) : null;
  const words = q.split(/\s+/).filter(Boolean);
  const filtered = posts.filter((p) => (!category || p.category === category) && words.every((w) => `${p.title} ${p.excerpt} ${p.tags.join(" ")}`.toLowerCase().includes(w)));
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(pageCount, Math.max(1, Number(one(sp.page)) || 1));
  const items = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const href = (over: { category?: string | null; page?: number }) => {
    const p = new URLSearchParams();
    const c = over.category === undefined ? category : over.category;
    if (c) p.set("category", c);
    if (q) p.set("q", q);
    if (over.page && over.page > 1) p.set("page", String(over.page));
    const s = p.toString();
    return `/blog${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHero eyebrow={t("blog.eyebrow")} title={t("blog.title")} description={t("blog.description")}>
        <div className="mt-6 inline-flex items-center gap-4 rounded-2xl bg-white p-2 pr-5 shadow-card ring-1 ring-border">
          {/* eslint-disable-next-line @next/next/no-img-element -- local static brand asset */}
          <img src="/brand/logo.webp" width={1000} height={1000} alt="" aria-hidden="true" decoding="async" className="size-20 sm:size-24" />
          <p className="max-w-xs text-sm leading-snug font-medium text-slate-700">{t("intro.brandDesc")}</p>
        </div>
      </PageHero>
      <Section>
        <form method="get" action="/blog" role="search" className="flex gap-2">
          {category ? <input type="hidden" name="category" value={category} /> : null}
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input name="q" type="search" defaultValue={q} placeholder={t("blog.search")} aria-label={t("blog.search")} className={cn(inputClassName, "h-11 pl-9")} />
          </div>
          <Button type="submit" className="h-11">{t("sales.public.search")}</Button>
        </form>
        <nav aria-label={t("blog.allCategories")} className="mt-4 -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
            {[null, ...BLOG_CATEGORIES].map((c) => (
              <li key={c ?? "all"}>
                <Link href={href({ category: c, page: 1 })} aria-current={c === category ? "page" : undefined} className={cn("inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors", c === category ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent")}>
                  {c ? t(`blog.categories.${c}` as TranslationKey) : t("blog.allCategories")}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {items.length === 0 ? (
          <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
            <NewspaperIcon className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-medium">{failed ? t("sales.public.error") : posts.length ? t("blog.empty") : t("blog.noneYet")}</p>
          </div>
        ) : (
          <ul className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((p) => (
              <li key={p.id}>
                <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-card-hover motion-reduce:transform-none">
                  <Link href={`/blog/${p.slug}`} className="relative block aspect-[16/9] bg-muted" tabIndex={-1} aria-hidden>
                    {p.coverImage && /^https:\/\//.test(p.coverImage) ? (
                      // eslint-disable-next-line @next/next/no-img-element -- media-provider URL
                      <img src={p.coverImage} alt="" loading="lazy" className="size-full object-cover" />
                    ) : (
                      <span className="flex size-full items-center justify-center text-muted-foreground"><NewspaperIcon className="size-8" /></span>
                    )}
                  </Link>
                  <div className="flex flex-1 flex-col gap-2 p-5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-primary">{t(`blog.categories.${p.category}` as TranslationKey)}</p>
                    <h2 className="text-lg font-semibold leading-snug">
                      <Link href={`/blog/${p.slug}`} className="hover:text-primary">{p.title}</Link>
                    </h2>
                    <p className="line-clamp-3 text-sm text-muted-foreground">{p.excerpt}</p>
                    <p className="mt-auto pt-2 text-xs text-muted-foreground">
                      {formatDate(new Date(p.publishedAtMs), locale)} · {t("blog.minRead", { count: readingMinutes(p.content) })}
                    </p>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}

        {pageCount > 1 ? (
          <nav className="mt-8 flex items-center justify-between" aria-label="Pagination">
            <Button asChild variant="outline" className={cn(page <= 1 && "pointer-events-none opacity-50")}><Link href={href({ page: page - 1 })}>{t("blog.prev")}</Link></Button>
            <p className="text-sm text-muted-foreground">{t("blog.page", { page, count: pageCount })}</p>
            <Button asChild variant="outline" className={cn(page >= pageCount && "pointer-events-none opacity-50")}><Link href={href({ page: page + 1 })}>{t("blog.next")}</Link></Button>
          </nav>
        ) : null}
      </Section>
    </>
  );
}

