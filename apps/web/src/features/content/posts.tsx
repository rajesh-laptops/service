"use client";

import * as S from "@lsc/validation";
import { orderBy } from "firebase/firestore";
import { ExternalLinkIcon, Loader2Icon, MegaphoneIcon, PencilIcon, PlusIcon, UploadIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ActionDialog } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { PortalPage } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FIREBASE_WEB_DEFAULTS } from "@/config/firebase-web";
import { useReady } from "@/features/admin/operations";
import { useContentRole, WorkflowActions, WorkflowBadge, type Workflow } from "@/features/content/workflow-ui";
import { runCommand } from "@/lib/api/client";
import { clientEnv } from "@/lib/env/client-env";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { uploadFiles } from "@/lib/data/uploads";
import { notifyApiError } from "@/lib/feedback/notify";
import { useI18n } from "@/lib/i18n/provider";
import { refurbishedImageUrl } from "@/lib/public/image-url";
import { formatDate } from "@/lib/utils/format";

export const POST_CATEGORY_LABEL: Record<(typeof S.SITE_POST_CATEGORIES)[number], string> = {
  repair_update: "Repair update",
  offer: "Offer",
  refurbished: "Refurbished laptops",
  announcement: "Workshop announcement",
};

type Ts = { toMillis?: () => number; toDate?: () => Date } | null | undefined;

export interface SitePostRow {
  id: string;
  title: string;
  caption: string;
  category: (typeof S.SITE_POST_CATEGORIES)[number];
  images?: string[];
  link?: string | null;
  publishAt?: Ts;
  status: "draft" | "published" | "archived";
  deleted?: boolean;
  workflow?: Workflow | null;
  createdByUid?: string;
  createdByName?: string;
  reviewNote?: string;
  createdAt?: Ts;
  [k: string]: unknown;
}

const bucket = () => clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? FIREBASE_WEB_DEFAULTS.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
const ms = (v: Ts) => v?.toMillis?.() ?? 0;

/** `<input type="datetime-local">` value ↔ ISO with offset. */
function toLocalInput(v: Ts): string {
  const d = v?.toDate?.();
  if (!d) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function PostEditorDialog({ existing }: { existing?: SitePostRow }) {
  const { t } = useI18n();
  const { canPublish } = useContentRole();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [category, setCategory] = useState<SitePostRow["category"]>("offer");
  const [images, setImages] = useState<string[]>([]);
  const [link, setLink] = useState("");
  const [publishAt, setPublishAt] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folderKey] = useState(() => existing?.id ?? (globalThis.crypto?.randomUUID?.() ?? String(Date.now())).replace(/-/g, ""));

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setTitle(existing?.title ?? "");
      setCaption(existing?.caption ?? "");
      setCategory(existing?.category ?? "offer");
      setImages(existing?.images ?? []);
      setLink(existing?.link ?? "");
      setPublishAt(toLocalInput(existing?.publishAt));
      setError(null);
    }
  };

  const onFiles = async (list: FileList | null) => {
    const files = Array.from(list ?? []).slice(0, 6 - images.length);
    if (!files.length) return;
    setUploading(true);
    setError(null);
    try {
      const paths = await uploadFiles(files, `posts/${folderKey}`);
      setImages((cur) => [...cur, ...paths].slice(0, 6));
      if (paths.length < files.length) setError("Some photos could not be uploaded. Please try again.");
    } catch {
      setError(t("errors.generic"));
    } finally {
      setUploading(false);
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const payload = {
      ...(existing ? { postId: existing.id } : {}),
      title: title.trim(),
      caption: caption.trim(),
      category,
      images,
      ...(link.trim() ? { link: link.trim() } : {}),
      ...(publishAt ? { publishAt: new Date(publishAt).toISOString() } : {}),
    };
    const parsed = S.saveSitePostSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(issue?.path[0] === "link" ? "Use a full https:// link." : "Please add a title (3+ letters) and a caption.");
      return;
    }
    setSaving(true);
    try {
      const res = await runCommand("saveSitePost", parsed.data);
      if (res.ok) {
        toast.success(existing ? t("common.saved") : canPublish ? "Post published" : "Saved as a draft — submit it for approval");
        setOpen(false);
      } else notifyApiError(t, res.error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {existing ? (
          <Button size="sm" variant="ghost" data-testid={`post-edit-${existing.id}`}>
            <PencilIcon className="size-4" /> {t("common.edit")}
          </Button>
        ) : (
          <Button data-testid="post-new">
            <PlusIcon className="size-4" /> New post
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{existing ? "Edit post" : "New post"}</DialogTitle>
          <DialogDescription>
            {canPublish ? "Your posts go live on the Updates page straight away (or at the scheduled time)." : "Saved as a draft. Submit it for approval — it appears on the website after a manager approves it."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-3" noValidate>
          <div className="grid gap-1.5">
            <Label htmlFor="post-title">Title</Label>
            <Input id="post-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Diwali offer: 20% off battery replacement" required />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="post-category">Category</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as SitePostRow["category"])}>
              <SelectTrigger id="post-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {S.SITE_POST_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {POST_CATEGORY_LABEL[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="post-caption">Caption</Label>
            <Textarea id="post-caption" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={2000} rows={5} required />
          </div>
          <div className="grid gap-1.5">
            <Label>Photos (up to 6)</Label>
            {images.length ? (
              <div className="flex flex-wrap gap-2">
                {images.map((p) => {
                  const src = refurbishedImageUrl(bucket(), p);
                  return (
                    <div key={p} className="relative size-20 overflow-hidden rounded-lg border border-border bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element -- uploaded preview */}
                      {src ? <img src={src} alt="" className="size-full object-cover" /> : null}
                      <button type="button" aria-label="Remove photo" className="absolute top-1 right-1 rounded-full bg-background/90 p-0.5" onClick={() => setImages((cur) => cur.filter((x) => x !== p))}>
                        <XIcon className="size-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}
            {images.length < 6 ? (
              <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm hover:bg-muted">
                {uploading ? <Loader2Icon className="size-4 animate-spin" /> : <UploadIcon className="size-4" />}
                {uploading ? "Uploading…" : "Add photos"}
                <input type="file" accept="image/*" multiple className="sr-only" disabled={uploading} onChange={(e) => { void onFiles(e.target.files); e.target.value = ""; }} data-testid="post-photos" />
              </label>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="post-schedule">Show from (optional)</Label>
              <Input id="post-schedule" type="datetime-local" value={publishAt} onChange={(e) => setPublishAt(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="post-link">Link (optional)</Label>
              <Input id="post-link" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />
            </div>
          </div>
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={saving || uploading} data-testid="post-save">
              {saving ? <Loader2Icon className="size-4 animate-spin" /> : null} {t("common.save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Promotional posts for the website's Updates page — staff draft, a manager approves. */
export function PostsManager() {
  const { ready } = useReady();
  const { canAuthor, canPublish, uid } = useContentRole();
  const all = useLiveCollection<SitePostRow>(ready && canAuthor ? "sitePosts" : null, [orderBy("createdAt", "desc")], [ready, canAuthor]);
  const state = all.data ? { ...all, data: all.data.filter((p) => !p.deleted) } : all;
  const canEdit = (p: SitePostRow) => canPublish || (p.createdByUid === uid && p.status === "draft" && p.workflow !== "pending");

  return (
    <PortalPage
      title="Posts"
      description="Offers, repair updates, refurbished laptop promotions and workshop news for the website's Updates page."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/updates" target="_blank">
              <ExternalLinkIcon className="size-4" /> View on website
            </Link>
          </Button>
          {canAuthor ? <PostEditorDialog /> : null}
        </div>
      }
    >
      <LiveTable
        testId="posts-table"
        state={state}
        csvName="website-posts"
        searchText={(p) => `${p.title} ${p.caption} ${POST_CATEGORY_LABEL[p.category] ?? ""} ${p.createdByName ?? ""}`}
        empty={{ icon: MegaphoneIcon, title: "No posts yet" }}
        columns={[
          {
            id: "title",
            header: "Post",
            cell: (p) => {
              const src = p.images?.[0] ? refurbishedImageUrl(bucket(), p.images[0]) : null;
              return (
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- thumbnail */}
                  {src ? <img src={src} alt="" className="size-11 shrink-0 rounded-md object-cover" /> : <div className="size-11 shrink-0 rounded-md bg-muted" />}
                  <div className="min-w-0">
                    <p className="font-medium">{p.title}</p>
                    <p className="max-w-xs truncate text-xs text-muted-foreground">{p.caption}</p>
                  </div>
                </div>
              );
            },
            value: (p) => p.title,
            sortable: true,
          },
          { id: "category", header: "Category", cell: (p) => <span className="text-sm">{POST_CATEGORY_LABEL[p.category] ?? p.category}</span>, value: (p) => p.category },
          {
            id: "when",
            header: "Shows from",
            cell: (p) => {
              const at = ms(p.publishAt);
              return <span className="text-xs text-muted-foreground">{at ? `${formatDate(new Date(at))}${at > Date.now() ? " (scheduled)" : ""}` : "Immediately"}</span>;
            },
            value: (p) => ms(p.publishAt) || ms(p.createdAt),
            sortable: true,
          },
          {
            id: "status",
            header: "Status",
            cell: (p) => (
              <div className="flex flex-col items-start gap-1">
                <WorkflowBadge doc={p} live={p.status === "published"} />
                {p.createdByName ? <span className="text-[11px] text-muted-foreground">by {p.createdByName}</span> : null}
              </div>
            ),
            value: (p) => p.status,
          },
          {
            id: "actions",
            header: "Actions",
            cell: (p) => (
              <div className="flex flex-wrap items-center gap-1">
                <WorkflowActions type="post" doc={p} live={p.status === "published"} compact />
                {canEdit(p) ? <PostEditorDialog existing={p} /> : null}
                {canEdit(p) ? (
                  <ActionDialog
                    command="deleteSitePost"
                    title="Delete this post?"
                    description={`"${p.title}" will be removed from the website and this list.`}
                    triggerLabel="Delete"
                    triggerVariant="ghost"
                    schema={S.sitePostRefSchema}
                    extra={{ postId: p.id }}
                    success="Post deleted"
                    fields={[]}
                  />
                ) : null}
              </div>
            ),
          },
        ]}
      />
    </PortalPage>
  );
}
