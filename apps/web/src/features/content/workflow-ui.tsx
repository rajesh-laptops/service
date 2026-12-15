"use client";

import * as S from "@lsc/validation";
import { CheckCircle2Icon, EyeIcon, EyeOffIcon, SendIcon, XCircleIcon } from "lucide-react";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { Badge } from "@/components/ui/badge";
import { useReady } from "@/features/admin/operations";

export type ContentType = (typeof S.CONTENT_TYPE_VALUES)[number];
export type Workflow = "draft" | "pending" | "approved" | "rejected";

/** Who may do what with website content (the server checks the same rules). */
export function useContentRole() {
  const { ready, profile, has } = useReady();
  const canPublish = profile?.role === "admin" || has("content.publish") || has("settings.manage");
  const canAuthor = canPublish || has("content.create");
  return { ready, uid: profile?.uid ?? null, canPublish, canAuthor, has };
}

type Doc = { id: string; workflow?: Workflow | null; createdByUid?: string | null; createdBy?: string | null; reviewNote?: string | null; reviewedByName?: string | null };

export function workflowOf(doc: Doc, live: boolean): Workflow {
  return doc.workflow ?? (live ? "approved" : "draft");
}

/** Status chip: Draft · Waiting for approval · Changes needed · Live / Not shown. */
export function WorkflowBadge({ doc, live }: { doc: Doc; live: boolean }) {
  const wf = workflowOf(doc, live);
  if (wf === "pending") return <Badge tone="warning" data-testid="wf-badge">Waiting for approval</Badge>;
  if (wf === "rejected") return <Badge tone="danger" data-testid="wf-badge">Changes needed</Badge>;
  if (wf === "draft") return <Badge tone="neutral" data-testid="wf-badge">Draft</Badge>;
  return live ? <Badge tone="success" data-testid="wf-badge">Live</Badge> : <Badge tone="neutral" data-testid="wf-badge">Approved · not shown</Badge>;
}

/**
 * Workflow buttons for one item: Submit (author), Approve / Reject (manager, when waiting),
 * Publish / Unpublish (manager, when approved). The manager's note is shown when changes are needed.
 */
export function WorkflowActions({ type, doc, live, onDone, compact = false }: { type: ContentType; doc: Doc; live: boolean; onDone?: () => void; compact?: boolean }) {
  const { uid, canPublish, canAuthor } = useContentRole();
  const wf = workflowOf(doc, live);
  const own = (doc.createdByUid ?? doc.createdBy) === uid;
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid={`wf-actions-${doc.id}`}>
      {canAuthor && !canPublish && own && (wf === "draft" || wf === "rejected") ? (
        <CommandButton command="submitContent" input={{ type, id: doc.id }} label={<><SendIcon /> Submit for approval</>} variant="outline" success="Sent to the manager for approval" onDone={onDone} testId={`wf-submit-${doc.id}`} />
      ) : null}
      {canPublish && wf === "pending" ? (
        <>
          <CommandButton command="reviewContent" input={{ type, id: doc.id, decision: "approve" }} label={<><CheckCircle2Icon /> Approve &amp; publish</>} success="Approved — it's on the website now" onDone={onDone} testId={`wf-approve-${doc.id}`} />
          <ActionDialog
            command="reviewContent"
            title="Send back for changes"
            description="The author gets your note and can fix and resubmit."
            triggerLabel={<><XCircleIcon /> Reject</>}
            triggerVariant="ghost"
            triggerTestId={`wf-reject-${doc.id}`}
            schema={S.reviewContentSchema}
            extra={{ type, id: doc.id, decision: "reject" }}
            success="Sent back to the author"
            onDone={onDone}
            fields={[{ name: "note", label: "What needs to change?", type: "textarea", required: true }]}
          />
        </>
      ) : null}
      {canPublish && wf !== "pending" && (wf === "approved" || wf === "draft" || wf === "rejected") ? (
        live ? (
          <CommandButton command="setContentPublished" input={{ type, id: doc.id, published: false }} label={<><EyeOffIcon /> {compact ? "" : "Unpublish"}</>} variant="ghost" success="Taken off the website" onDone={onDone} testId={`wf-unpublish-${doc.id}`} />
        ) : (
          <CommandButton command="setContentPublished" input={{ type, id: doc.id, published: true }} label={<><EyeIcon /> {compact ? "" : "Publish"}</>} variant="ghost" success="Published on the website" onDone={onDone} testId={`wf-publish-${doc.id}`} />
        )
      ) : null}
      {wf === "rejected" && doc.reviewNote ? <p className="w-full text-xs text-destructive" data-testid={`wf-note-${doc.id}`}>{doc.reviewedByName ? `${doc.reviewedByName}: ` : ""}{doc.reviewNote}</p> : null}
    </div>
  );
}
