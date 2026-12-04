"use client";

import { BLOG_CATEGORIES } from "@lsc/constants";
import type { BlogPostDoc } from "@lsc/shared-types";
import { saveBlogPostSchema, toFieldErrors } from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { ArrowLeftIcon, ExternalLinkIcon, ImagePlusIcon, Loader2Icon, NewspaperIcon, PlusIcon, SaveIcon, Trash2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { CommandButton } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { PortalPage } from "@/components/app/page";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Textarea, inputClassName } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { uploadFiles, validateUpload } from "@/lib/data/uploads";
import { notifyApiError } from "@/lib/feedback/notify";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate } from "@/lib/utils/format";

type Row = BlogPostDoc & { id: string };

export function AdminBlog() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const state = useLiveCollection<Row>("blogPosts", [orderBy("updatedAt", "desc")], [], 500);
  return (
    <PortalPage
      title={t("blog.admin.title")}
      description={t("blog.admin.description")}
      actions={
        <Button asChild variant="accent">
          <Link href="/admin/blog/new"><PlusIcon /> {t("blog.admin.new")}</Link>
        </Button>
      }
    >
      <LiveTable
        testId="admin-blog"
        state={state}
        csvName="blog-posts"
        searchText={(p) => `${p.title} ${p.slug} ${p.tags?.join(" ") ?? ""}`}
        statusFilter={{ label: t("common.status"), options: [{ value: "DRAFT", label: t("blog.admin.status.DRAFT") }, { value: "PUBLISHED", label: t("blog.admin.status.PUBLISHED") }], get: (p) => p.status }}
        onRowClick={(p) => router.push(`/admin/blog/${p.id}`)}
        empty={{ icon: NewspaperIcon, title: t("blog.admin.empty") }}
        columns={[
          { id: "title", header: t("blog.admin.titleField"), cell: (p) => <span className="font-medium">{p.title}</span>, value: (p) => p.title, sortable: true },
          { id: "category", header: t("blog.admin.category"), cell: (p) => t(`blog.categories.${p.category}` as TranslationKey), value: (p) => p.category },
          { id: "status", header: t("common.status"), cell: (p) => <Badge tone={p.status === "PUBLISHED" ? "success" : "neutral"}>{t(`blog.admin.status.${p.status}` as TranslationKey)}</Badge>, value: (p) => p.status },
          { id: "updated", header: t("blog.admin.updated", { date: "" }).trim(), cell: (p) => (p.updatedAt ? formatDate(p.updatedAt.toDate(), locale) : "…"), value: (p) => p.updatedAt?.toMillis?.() ?? 0, sortable: true },
        ]}
      />
    </PortalPage>
  );
}

const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90)
    .replace(/-+$/g, "");

export function AdminBlogEditor({ postId }: { postId?: string }) {
  const { t } = useI18n();
  const doc = useLiveDoc<Row>(postId ? `blogPosts/${postId}` : null, [postId]);
  if (postId && doc.status === "loading") return <LoadingSkeleton variant="page" />;
  if (postId && (doc.status === "error" || !doc.data)) return <PortalPage title={t("blog.admin.edit")}><ErrorState /></PortalPage>;
  return <Editor key={postId ?? "new"} post={doc.data ?? null} />;
}

function Editor({ post }: { post: Row | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const { profile } = useAuth();
  const [f, setF] = useState(() => ({
    title: post?.title ?? "",
    slug: post?.slug ?? "",
    slugTouched: !!post,
    excerpt: post?.excerpt ?? "",
    content: post?.content ?? "",
    coverImage: post?.coverImage ?? null,
    coverAlt: post?.coverAlt ?? "",
    category: post?.category ?? "",
    tags: (post?.tags ?? []).join(", "),
    seoTitle: post?.seoTitle ?? "",
    seoDescription: post?.seoDescription ?? "",
  }));
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [uploadKey] = useState(() => post?.id ?? `draft-${Date.now()}`);
  const save = useCommand<{ postId: string }>("saveBlogPost", { silent: true });
  const del = useCommand("deleteBlogPost", { success: t("blog.admin.done") });

  const set = (k: keyof typeof f, v: string | null | boolean) => setF((s) => ({ ...s, [k]: v, ...(k === "title" && !s.slugTouched ? { slug: slugify(String(v)) } : {}) }));
  const err = (k: string) => {
    const m = errors[k]?.[0];
    return m ? (m.startsWith("validation.") ? t(m as TranslationKey) : m) : null;
  };

  const input = () => ({
    ...(post ? { postId: post.id } : {}),
    title: f.title,
    slug: f.slug,
    excerpt: f.excerpt,
    content: f.content,
    coverImage: f.coverImage,
    coverAlt: f.coverAlt || undefined,
    category: f.category || undefined,
    tags: f.tags.split(",").map((x) => x.trim()).filter(Boolean),
    seoTitle: f.seoTitle || undefined,
    seoDescription: f.seoDescription || undefined,
  });

  const onSave = async () => {
    const parsed = saveBlogPostSchema.safeParse(input());
    if (!parsed.success) return setErrors(toFieldErrors(parsed.error));
    setErrors({});
    const res = await save.run(parsed.data);
    if (!res.ok) {
      setErrors(res.error.fieldErrors ?? {});
      return notifyApiError(t, res.error);
    }
    toast.success(t("blog.admin.saved"));
    if (!post) router.replace(`/admin/blog/${res.data.postId}`);
  };

  const onCover = async (file: File | undefined) => {
    if (!file) return;
    const bad = validateUpload(file, "image");
    if (bad) return setErrors((e) => ({ ...e, coverImage: [bad] }));
    setUploading(true);
    try {
      const [url] = await uploadFiles([file], `blog/${uploadKey}`, "image");
      if (url) set("coverImage", url);
    } catch (e) {
      setErrors((x) => ({ ...x, coverImage: [e instanceof Error ? e.message : "validation.uploadFailed"] }));
    } finally {
      setUploading(false);
    }
  };

  const field = (name: keyof typeof f, label: string, el: React.ReactNode, hint?: string) => (
    <div className="space-y-1.5">
      <label htmlFor={`blog-${name}`} className="text-sm font-medium">{label}</label>
      {el}
      {err(name) ? <p className="text-xs text-destructive">{err(name)}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );

  return (
    <PortalPage
      title={post ? t("blog.admin.edit") : t("blog.admin.new")}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="ghost" size="sm"><Link href="/admin/blog"><ArrowLeftIcon /> {t("blog.admin.back")}</Link></Button>
          {post?.status === "PUBLISHED" ? <Button asChild variant="outline" size="sm"><Link href={`/blog/${post.slug}`} target="_blank"><ExternalLinkIcon /> {t("blog.admin.view")}</Link></Button> : null}
        </div>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardContent className="space-y-4 pt-6">
            {field("title", t("blog.admin.titleField"), <Input id="blog-title" value={f.title} maxLength={140} onChange={(e) => set("title", e.target.value)} />)}
            {field("slug", t("blog.admin.slug"), <Input id="blog-slug" value={f.slug} maxLength={90} onChange={(e) => setF((s) => ({ ...s, slug: slugify(e.target.value), slugTouched: true }))} />, t("blog.admin.slugHint"))}
            {field("excerpt", t("blog.admin.excerpt"), <Textarea id="blog-excerpt" rows={2} maxLength={300} value={f.excerpt} onChange={(e) => set("excerpt", e.target.value)} />, t("blog.admin.excerptHint"))}
            {field("content", t("blog.admin.content"), <Textarea id="blog-content" rows={20} value={f.content} onChange={(e) => set("content", e.target.value)} className="font-mono text-sm" />, t("blog.admin.contentHint"))}
          </CardContent>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3 pt-6">
              {post ? <Badge tone={post.status === "PUBLISHED" ? "success" : "neutral"}>{t(`blog.admin.status.${post.status}` as TranslationKey)}</Badge> : null}
              <Button className="w-full" onClick={() => void onSave()} disabled={save.pending || uploading} data-testid="blog-save">
                {save.pending ? <Loader2Icon className="animate-spin" /> : <SaveIcon />} {t("common.save")}
              </Button>
              {post ? (
                post.status === "PUBLISHED" ? (
                  <CommandButton command="setBlogPostStatus" input={{ postId: post.id, status: "DRAFT" }} label={t("blog.admin.unpublish")} success={t("blog.admin.done")} />
                ) : (
                  <CommandButton command="setBlogPostStatus" input={{ postId: post.id, status: "PUBLISHED" }} label={t("blog.admin.publish")} success={t("blog.admin.done")} variant="accent" testId="blog-publish" />
                )
              ) : null}
              {post && profile?.role === "admin" ? (
                <Button variant="ghost" className="w-full text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
                  <Trash2Icon /> {t("blog.admin.delete")}
                </Button>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-4 pt-6">
              {field(
                "category",
                t("blog.admin.category"),
                <select id="blog-category" className={inputClassName} value={f.category} onChange={(e) => set("category", e.target.value)}>
                  <option value="">{t("sales.form.select")}</option>
                  {BLOG_CATEGORIES.map((c) => <option key={c} value={c}>{t(`blog.categories.${c}` as TranslationKey)}</option>)}
                </select>,
              )}
              {field("tags", t("blog.admin.tags"), <Input id="blog-tags" value={f.tags} onChange={(e) => set("tags", e.target.value)} />)}
              <div className="space-y-1.5">
                <p className="text-sm font-medium">{t("blog.admin.cover")}</p>
                {f.coverImage ? (
                  <div className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element -- media-provider URL */}
                    <img src={f.coverImage} alt="" className="aspect-[16/9] w-full rounded-lg border border-border object-cover" />
                    <Button size="sm" variant="ghost" onClick={() => set("coverImage", null)}><XIcon /> {t("blog.admin.removeCover")}</Button>
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-input px-4 py-4 text-sm text-muted-foreground hover:bg-accent">
                    {uploading ? <Loader2Icon className="size-4 animate-spin" /> : <ImagePlusIcon className="size-4" />} {t("blog.admin.uploadCover")}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void onCover(e.target.files?.[0])} />
                  </label>
                )}
                {err("coverImage") ? <p className="text-xs text-destructive">{err("coverImage")}</p> : null}
              </div>
              {field("coverAlt", t("blog.admin.coverAlt"), <Input id="blog-coverAlt" value={f.coverAlt} maxLength={160} onChange={(e) => set("coverAlt", e.target.value)} />)}
              {field("seoTitle", t("blog.admin.seoTitle"), <Input id="blog-seoTitle" value={f.seoTitle} maxLength={70} onChange={(e) => set("seoTitle", e.target.value)} />)}
              {field("seoDescription", t("blog.admin.seoDescription"), <Textarea id="blog-seoDescription" rows={2} maxLength={170} value={f.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} />)}
            </CardContent>
          </Card>
        </div>
      </div>
      {post ? (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={t("blog.admin.deleteTitle")}
          description={t("blog.admin.deleteBody")}
          confirmLabel={t("blog.admin.delete")}
          cancelLabel={t("common.cancel")}
          destructive
          onConfirm={async () => {
            const res = await del.run({ postId: post.id });
            if (res.ok) router.replace("/admin/blog");
          }}
        />
      ) : null}
    </PortalPage>
  );
}
