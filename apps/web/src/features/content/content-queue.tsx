"use client";

import { ClipboardCheckIcon, ExternalLinkIcon, ImagesIcon, InstagramIcon, LaptopIcon, Loader2Icon, MegaphoneIcon, NewspaperIcon, RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PortalPage } from "@/components/app/page";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FIREBASE_WEB_DEFAULTS } from "@/config/firebase-web";
import { useContentRole, WorkflowActions, WorkflowBadge, type Workflow } from "@/features/content/workflow-ui";
import { runCommand } from "@/lib/api/client";
import { clientEnv } from "@/lib/env/client-env";
import { refurbishedImageUrl } from "@/lib/public/image-url";
import { formatDate } from "@/lib/utils/format";

type ContentType = "refurbished" | "blog" | "post" | "gallery" | "instagram";

interface ContentRow {
  type: ContentType;
  id: string;
  title: string;
  subtitle: string | null;
  image: string | null;
  workflow: Workflow;
  live: boolean;
  createdByName: string | null;
  createdByUid: string | null;
  reviewedByName: string | null;
  reviewNote: string | null;
  updatedAtMs: number;
  submittedAtMs: number | null;
}

const TYPE: Record<ContentType, { label: string; icon: typeof LaptopIcon; path: string }> = {
  refurbished: { label: "Refurbished laptop", icon: LaptopIcon, path: "refurbished" },
  blog: { label: "Blog", icon: NewspaperIcon, path: "blog" },
  post: { label: "Post", icon: MegaphoneIcon, path: "posts" },
  gallery: { label: "Gallery", icon: ImagesIcon, path: "gallery" },
  instagram: { label: "Instagram", icon: InstagramIcon, path: "instagram" },
};

const bucket = () => clientEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? FIREBASE_WEB_DEFAULTS.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;

/** Where to open the item for editing in this portal. */
function editHref(base: "/admin" | "/staff", r: ContentRow): string {
  if (r.type === "blog") return `${base}/blog/${r.id}`;
  if (base === "/admin" && (r.type === "gallery" || r.type === "instagram")) return "/admin/media";
  return `${base}/${TYPE[r.type].path}`;
}

/**
 * One list of website content across all modules.
 * - Staff authors: "My submissions" (drafts, waiting, changes needed, live).
 * - Managers / admin: "Waiting for approval" first, plus everything.
 * Approve / reject / publish happen here with the same buttons as on each module's page.
 */
export function ContentQueue({ base = "/staff" }: { base?: "/admin" | "/staff" }) {
  const { ready, canAuthor, canPublish } = useContentRole();
  const [chosenScope, setScope] = useState<"mine" | "pending" | "all" | null>(null);
  // Managers / admin land on the approval queue; staff authors on their own submissions.
  const scope = chosenScope ?? (canPublish || base === "/admin" ? "pending" : "mine");
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<{ key: string; rows: ContentRow[]; error: string | null } | null>(null);
  const key = `${scope}:${tick}`;
  const enabled = ready && (canAuthor || canPublish);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void runCommand("listContent", { scope }).then((res) => {
      if (!alive) return;
      setResult(res.ok ? { key, rows: (res.data as { rows: ContentRow[] }).rows, error: null } : { key, rows: [], error: "Could not load the list. Please try again." });
    });
    return () => {
      alive = false;
    };
  }, [enabled, scope, key]);

  const load = useCallback(() => setTick((n) => n + 1), []);
  const loading = enabled && result?.key !== key;
  const rows = result && (!loading || result.rows.length) ? result.rows : null;
  const error = result?.error ?? null;

  if (ready && !canAuthor && !canPublish) {
    return (
      <PortalPage title="Website content">
        <EmptyState icon={ClipboardCheckIcon} title="You don't have access to website content" description="Ask the admin to give you permission in Roles & permissions." />
      </PortalPage>
    );
  }

  return (
    <PortalPage
      title={canPublish ? "Content approvals" : "My submissions"}
      description={canPublish ? "Check what staff have submitted, then approve it to put it on the website — or send it back with a note." : "Everything you've created for the website, and where it is in the approval process."}
      actions={
        <Button variant="outline" onClick={load} disabled={loading} data-testid="content-refresh">
          {loading ? <Loader2Icon className="size-4 animate-spin" /> : <RefreshCwIcon className="size-4" />} Refresh
        </Button>
      }
    >
      {canPublish ? (
        <Tabs value={scope} onValueChange={(v) => setScope(v as typeof scope)}>
          <TabsList>
            <TabsTrigger value="pending" data-testid="content-tab-pending">Waiting for approval</TabsTrigger>
            <TabsTrigger value="all">All content</TabsTrigger>
            <TabsTrigger value="mine">Created by me</TabsTrigger>
          </TabsList>
        </Tabs>
      ) : null}

      {error ? <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">{error}</p> : null}

      {rows === null ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2Icon className="size-4 animate-spin" /> Loading…</div>
      ) : rows.length === 0 && !error ? (
        <EmptyState icon={ClipboardCheckIcon} title={scope === "pending" ? "Nothing waiting for approval" : "No content yet"} description={scope === "pending" ? "New submissions from staff will appear here." : "Create a refurbished listing, blog, post, gallery photo or Instagram post to get started."} />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="content-queue">
          {rows.map((r) => {
            const T = TYPE[r.type];
            const src = r.image ? refurbishedImageUrl(bucket(), r.image) : null;
            return (
              <li key={`${r.type}-${r.id}`} className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between" data-testid="content-row">
                <div className="flex min-w-0 items-center gap-3">
                  {src ? (
                    // eslint-disable-next-line @next/next/no-img-element -- thumbnail
                    <img src={src} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
                  ) : (
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-muted"><T.icon className="size-5 text-muted-foreground" /></span>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-foreground">{T.label}</p>
                    <p className="truncate font-medium">{r.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {r.createdByName ? `by ${r.createdByName} · ` : ""}
                      {r.submittedAtMs ? `sent ${formatDate(new Date(r.submittedAtMs))}` : `updated ${formatDate(new Date(r.updatedAtMs))}`}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <WorkflowBadge doc={r} live={r.live} />
                  <WorkflowActions type={r.type} doc={r} live={r.live} compact onDone={load} />
                  <Button asChild size="sm" variant="ghost">
                    <Link href={editHref(base, r)}><ExternalLinkIcon className="size-4" /> Open</Link>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </PortalPage>
  );
}
