"use client";

import { BLOG_CATEGORIES } from "@lsc/constants";
import type { BlogPostDoc } from "@lsc/shared-types";
import { saveBlogPostSchema, toFieldErrors } from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { ArrowLeftIcon, ExternalLinkIcon, ImagePlusIcon, Loader2Icon, NewspaperIcon, PlusIcon, SaveIcon, Trash2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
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
import { ArticleBody } from "@/features/blog/article";
import { useContentRole, WorkflowActions, WorkflowBadge } from "@/features/content/workflow-ui";
import { useCommand } from "@/hooks/use-command";
import { useLiveCollection, useLiveDoc } from "@/lib/data/firestore-hooks";
import { uploadFiles, validateUpload } from "@/lib/data/uploads";
import { notifyApiError } from "@/lib/feedback/notify";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { formatDate } from "@/lib/utils/format";

type Row = BlogPostDoc & { id: string };

/** Admin and staff share these screens; links follow the current portal. */
function useBlogBase() {
  const path = usePathname() ?? "";
  return path.startsWith("/staff") ? "/staff/blog" : "/admin/blog";
}

export function AdminBlog() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const base = useBlogBase();
  const { canPublish } = useContentRole();
  const state = useLiveCollection<Row>("blogPosts", [orderBy("updatedAt", "desc")], [], 500);
  return (
    <PortalPage
      title={t("blog.admin.title")}
      description={t("blog.admin.description")}
      actions={
        <Button asChild>
          <Link href={`${base}/new`}><PlusIcon /> {t("blog.admin.new")}</Link>
        </Button>
      }
    >
      <LiveTable
        testId="admin-blog"
        state={state}
        csvName="blog-posts"
        searchText={(p) => `${p.title} ${p.slug} ${p.tags?.join(" ") ?? ""}`}
        statusFilter={{ label: t("common.status"), options: [{ value: "DRAFT", label: t("blog.admin.status.DRAFT") }, { value: "PENDING", label: "Waiting for approval" }, { value: "PUBLISHED", label: t("blog.admin.status.PUBLISHED") }, { value: "ARCHIVED", label: "Archived" }], get: (p) => (p.workflow === "pending" ? "PENDING" : p.status) }}
        onRowClick={(p) => router.push(`${base}/${p.id}`)}
        empty={{ icon: NewspaperIcon, title: t("blog.admin.empty") }}
        columns={[
          { id: "title", header: t("blog.admin.titleField"), cell: (p) => <span className="font-medium">{p.title}</span>, value: (p) => p.title, sortable: true },
          { id: "category", header: t("blog.admin.category"), cell: (p) => t(`blog.categories.${p.category}` as TranslationKey), value: (p) => p.category },
          { id: "status", header: t("common.status"), cell: (p) => <div className="flex flex-col items-start gap-1"><WorkflowBadge doc={p} live={p.status === "PUBLISHED"} />{p.status === "ARCHIVED" ? <Badge tone="outline">Archived</Badge> : null}</div>, value: (p) => p.status },
          { id: "author", header: "Author", cell: (p) => p.createdByName ?? p.authorName ?? "—", value: (p) => p.createdByName ?? p.authorName ?? "" },
          ...(canPublish ? [{ id: "review", header: "", cell: (p: Row) => <div onClick={(e) => e.stopPropagation()}><WorkflowActions type="blog" doc={p} live={p.status === "PUBLISHED"} compact /></div> }] : []),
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

/** Insert Markdown-style formatting around the selection in the content box. */
function FormatToolbar({ onInsert }: { onInsert: (before: string, after?: string, block?: boolean) => void }) {
  const btn = (label: string, title: string, fn: () => void) => (
    <Button type="button" size="sm" variant="ghost" className="h-8 px-2 font-semibold" title={title} aria-label={title} onClick={fn}>{label}</Button>
  );
  return (
    <div className="flex flex-wrap items-center gap-0.5 rounded-md border border-border bg-muted/40 p-0.5" role="toolbar" aria-label="Formatting" data-testid="blog-toolbar">
      {btn("H", "Heading", () => onInsert("## ", "", true))}
      {btn("B", "Bold", () => onInsert("**", "**"))}
      {btn("I", "Italic", () => onInsert("_", "_"))}
      {btn("•", "Bullet list", () => onInsert("- ", "", true))}
      {btn("1.", "Numbered list", () => onInsert("1. ", "", true))}
      {btn("🔗", "Link", () => onInsert("[", "](https://)"))}
    </div>
  );
}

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
  const base = useBlogBase();
  const { canPublish } = useContentRole();
  const [preview, setPreview] = useState(false);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const insert = (before: string, after = "", block = false) => {
    const el = contentRef.current;
    const v = f.content;
    const start = el?.selectionStart ?? v.length;
    const end = el?.selectionEnd ?? v.length;
    const sel = v.slice(start, end);
    const lead = block && start > 0 && v[start - 1] !== "\n" ? "\n" : "";
    const next = `${v.slice(0, start)}${lead}${before}${sel}${after}${v.slice(end)}`;
    set("content", next);
    requestAnimationFrame(() => {
      el?.focus();
      const pos = start + lead.length + before.length + sel.length;
      el?.setSelectionRange(pos, pos);
    });
  };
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
    if (!post) router.replace(`${base}/${res.data.postId}`);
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
          <Button asChild variant="ghost" size="sm"><Link href={base}><ArrowLeftIcon /> {t("blog.admin.back")}</Link></Button>
          {post?.status === "PUBLISHED" ? <Button asChild variant="outline" size="sm"><Link href={`/blog/${post.slug}`} target="_blank"><ExternalLinkIcon /> {t("blog.admin.view")}</Link></Button> : null}
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardContent className="space-y-4 pt-6">
            {field("title", t("blog.admin.titleField"), <Input id="blog-title" value={f.title} maxLength={140} onChange={(e) => set("title", e.target.value)} />)}
            {field("slug", t("blog.admin.slug"), <Input id="blog-slug" value={f.slug} maxLength={90} onChange={(e) => setF((s) => ({ ...s, slug: slugify(e.target.value), slugTouched: true }))} />, t("blog.admin.slugHint"))}
            {field("excerpt", t("blog.admin.excerpt"), <Textarea id="blog-excerpt" rows={2} maxLength={300} value={f.excerpt} onChange={(e) => set("excerpt", e.target.value)} />, t("blog.admin.excerptHint"))}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FormatToolbar onInsert={insert} />
              <Button type="button" size="sm" variant={preview ? "default" : "outline"} onClick={() => setPreview((p) => !p)} data-testid="blog-preview-toggle">{preview ? "Back to editing" : "Preview"}</Button>
            </div>
            {preview ? (
              <div className="rounded-xl border border-border p-4" data-testid="blog-preview">
                <h1 className="text-2xl font-semibold">{f.title || "Untitled"}</h1>
                {f.excerpt ? <p className="mt-2 text-muted-foreground">{f.excerpt}</p> : null}
                <div className="prose mt-4 max-w-none"><ArticleBody content={f.content} /></div>
              </div>
            ) : (
              field("content", t("blog.admin.content"), <Textarea ref={contentRef} id="blog-content" rows={20} value={f.content} onChange={(e) => set("content", e.target.value)} className="font-mono text-sm" />, t("blog.admin.contentHint"))
            )}
          </CardContent>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3 pt-6">
              {post ? <WorkflowBadge doc={post} live={post.status === "PUBLISHED"} /> : <p className="text-xs text-muted-foreground">{canPublish ? "Save, then publish when ready." : "Save as a draft, then submit it for approval."}</p>}
              <Button className="w-full" onClick={() => void onSave()} disabled={save.pending || uploading} data-testid="blog-save">
                {save.pending ? <Loader2Icon className="animate-spin" /> : <SaveIcon />} {t("common.save")}
              </Button>
              {post && canPublish ? (
                post.status === "PUBLISHED" ? (
                  <CommandButton command="setBlogPostStatus" input={{ postId: post.id, status: "ARCHIVED" }} label="Unpublish (archive)" success={t("blog.admin.done")} />
                ) : (
                  <CommandButton command="setBlogPostStatus" input={{ postId: post.id, status: "PUBLISHED" }} label={t("blog.admin.publish")} success={t("blog.admin.done")} testId="blog-publish" />
                )
              ) : null}
              {post ? <WorkflowActions type="blog" doc={post} live={post.status === "PUBLISHED"} /> : null}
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
            if (res.ok) router.replace(base);
          }}
        />
      ) : null}
    </PortalPage>
  );
}
