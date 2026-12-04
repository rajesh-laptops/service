import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArticleBody, readingMinutes } from "@/features/blog/article";
import { Section } from "@/features/public/section";
import { BlogPostingJsonLd, BreadcrumbJsonLd } from "@/features/public/seo";
import { getServerTranslator } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import { loadBlogPost, loadBlogPosts } from "@/lib/public/blog";
import { formatDate } from "@/lib/utils/format";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await loadBlogPost(slug).catch(() => null);
  if (!post) return { title: "Article not found", robots: { index: false } };
  const title = post.seoTitle || post.title;
  const description = post.seoDescription || post.excerpt;
  const image = post.coverImage && /^https:\/\//.test(post.coverImage) ? [{ url: post.coverImage, alt: post.coverAlt ?? post.title }] : undefined;
  return {
    title,
    description,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: { type: "article", title, description, images: image, publishedTime: new Date(post.publishedAtMs).toISOString(), tags: post.tags },
    twitter: { card: image ? "summary_large_image" : "summary", title, description },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const [{ t, locale }, post] = await Promise.all([getServerTranslator(), loadBlogPost(slug)]);
  if (!post) notFound();
  const related = (await loadBlogPosts()).posts.filter((p) => p.id !== post.id && (p.category === post.category || p.tags.some((tag) => post.tags.includes(tag)))).slice(0, 3);
  const categoryName = t(`blog.categories.${post.category}` as TranslationKey);

  return (
    <>
      <BlogPostingJsonLd post={post} />
      <BreadcrumbJsonLd items={[{ name: "Home", path: "/" }, { name: "Blog", path: "/blog" }, { name: post.title, path: `/blog/${post.slug}` }]} />
      <article>
        <header className="border-b border-border bg-muted/35">
          <div className="animate-page-enter mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
            <Link href="/blog" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeftIcon className="size-4" aria-hidden /> {t("blog.back")}
            </Link>
            <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-brand-accent">
              <Link href={`/blog?category=${post.category}`} className="hover:underline">{categoryName}</Link>
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{post.title}</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              {t("blog.by", { name: post.authorName })} · {t("blog.publishedOn", { date: formatDate(new Date(post.publishedAtMs), locale) })} · {t("blog.minRead", { count: readingMinutes(post.content) })}
            </p>
          </div>
        </header>
        <Section className="max-w-3xl">
          {post.coverImage && /^https:\/\//.test(post.coverImage) ? (
            // eslint-disable-next-line @next/next/no-img-element -- media-provider URL
            <img src={post.coverImage} alt={post.coverAlt ?? ""} className="mb-8 aspect-[16/9] w-full rounded-2xl border border-border object-cover" />
          ) : null}
          <ArticleBody content={post.content} />
          {post.tags.length ? (
            <ul className="mt-8 flex flex-wrap gap-2" aria-label="Tags">
              {post.tags.map((tag) => (
                <li key={tag}><Link href={`/blog?q=${encodeURIComponent(tag)}`} className="rounded-full bg-muted px-3 py-1 text-xs hover:bg-accent">#{tag}</Link></li>
              ))}
            </ul>
          ) : null}
        </Section>
      </article>
      {related.length ? (
        <Section tinted>
          <h2 className="text-xl font-semibold">{t("blog.related")}</h2>
          <ul className="mt-5 grid gap-5 sm:grid-cols-3">
            {related.map((p) => (
              <li key={p.id} className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-accent">{t(`blog.categories.${p.category}` as TranslationKey)}</p>
                <Link href={`/blog/${p.slug}`} className="mt-1 block font-semibold hover:text-primary">{p.title}</Link>
                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{p.excerpt}</p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
