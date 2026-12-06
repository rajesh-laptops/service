"use client";

import { isServiceWindowOpen } from "@lsc/business-rules";
import { NOTIFICATION_EVENTS, SUPPORTED_LOCALES, WHATSAPP_TEMPLATE_CATEGORIES } from "@lsc/constants";
import type { NotificationJobDoc, StaffProfile, WhatsAppConversationDoc, WhatsAppMessageDoc, WhatsAppTemplateDoc } from "@lsc/shared-types";
import * as S from "@lsc/validation";
import { orderBy, where } from "firebase/firestore";
import { AlertOctagonIcon, ArrowLeftIcon, CheckCircle2Icon, CopyIcon, FileTextIcon, MessageCircleIcon, MessagesSquareIcon, RefreshCwIcon, SendIcon, XCircleIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ActionDialog, CommandButton } from "@/components/app/action-dialog";
import { LiveTable } from "@/components/app/live-table";
import { PortalPage } from "@/components/app/page";
import { WhatsAppLivePreview } from "@/features/admin/whatsapp-preview";
import { StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { JobStatusBadge, MessageStatusBadge, StatusBadge, TemplateStatusBadge } from "@/components/feedback/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/features/auth/auth-provider";
import { useCommand } from "@/hooks/use-command";
import { newRequestId, runCommand } from "@/lib/api/client";
import { useLiveCollection } from "@/lib/data/firestore-hooks";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";
import { formatDateTime, formatPhone, formatRelative } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import { useReady } from "./operations";

interface WaStatus {
  configured: boolean;
  state: "not_configured" | "disconnected" | "connected";
  hasAccessToken: boolean;
  hasAppSecret: boolean;
  hasVerifyToken: boolean;
  phoneNumberIdMasked: string | null;
  businessAccountIdMasked: string | null;
  apiVersion: string;
  webhook: { verified: boolean; verifiedAt: string | null; lastEventAt: string | null };
  templates: { total: number; approved: number; pending?: number; rejected?: number; notSubmitted?: number };
  autoSetup?: { lastRunAt: string | null; webhook?: string | null; failed: { template: string; error: string }[] };
  checkedAt: string;
}

function useWaStatus() {
  const { getToken } = useAuth();
  const [status, setStatus] = useState<WaStatus | null>(null);
  const [error, setError] = useState(false);
  const load = async () => {
    const res = await runCommand<WaStatus>("getWhatsAppStatus", {}, await getToken());
    if (res.ok) {
      setStatus(res.data);
      setError(false);
    } else setError(true);
  };
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once
  }, []);
  return { status, error, reload: load };
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn("inline-flex items-center gap-1.5 font-medium", ok ? "text-success" : "text-muted-foreground")}>{ok ? <CheckCircle2Icon className="size-4" /> : <XCircleIcon className="size-4" />}</span>
    </li>
  );
}

export function AdminWhatsAppCenter() {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const { status, error, reload } = useWaStatus();
  const [since] = useState(() => new Date(Date.now() - 30 * 86_400_000));
  const messages = useLiveCollection<WhatsAppMessageDoc>(ready ? "whatsappMessages" : null, [where("createdAt", ">=", since), orderBy("createdAt", "desc")], [ready], 1000);
  const failed = useLiveCollection<WhatsAppMessageDoc>(ready ? "whatsappMessages" : null, [where("status", "==", "failed"), orderBy("createdAt", "desc")], [ready], 100);
  const jobs = useLiveCollection<NotificationJobDoc>(ready ? "notificationJobs" : null, [orderBy("createdAt", "desc")], [ready], 200);
  const out = (messages.data ?? []).filter((m) => m.direction === "outbound");
  const count = (s: string) => out.filter((m) => m.status === s).length;
  const webhookUrl = typeof window !== "undefined" ? `${window.location.origin}/api/whatsapp/webhook` : "";
  const state = status?.state ?? "not_configured";
  return (
    <PortalPage title={t("nav.items.whatsapp")} description={t("whatsapp.description")} actions={<Button variant="outline" onClick={() => void reload()}><RefreshCwIcon /> {t("common.refresh")}</Button>}>
      <WhatsAppLivePreview jobs={jobs} messages={messages} connected={state === "connected"} />
      <AutoSetupCard status={status} onDone={() => void reload()} />
      <section className="stagger-children grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("whatsapp.stats.sent")} value={out.length} icon={SendIcon} tone="blue" hint={t("whatsapp.last30")} />
        <StatCard label={t("whatsapp.stats.delivered")} value={count("delivered") + count("read")} icon={CheckCircle2Icon} tone="navy" />
        <StatCard label={t("whatsapp.stats.read")} value={count("read")} icon={MessageCircleIcon} tone="green" />
        <StatCard label={t("whatsapp.stats.failed")} value={count("failed")} icon={AlertOctagonIcon} tone="amber" />
      </section>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" data-testid="whatsapp-status">
          <CardHeader>
            <div><CardTitle>{t("whatsapp.connection")}</CardTitle><CardDescription>{t("whatsapp.connectionHint")}</CardDescription></div>
            <StatusBadge tone={state === "connected" ? "success" : state === "disconnected" ? "warning" : "neutral"} label={t(`whatsapp.states.${state}`)} />
          </CardHeader>
          <CardContent>
            {error ? <p className="text-sm text-destructive">{t("whatsapp.statusFailed")}</p> : !status ? <p className="text-sm text-muted-foreground">{t("common.loading")}</p> : (
              <ul className="divide-y divide-border rounded-lg border border-border px-4">
                <Check ok={status.hasAccessToken} label={t("whatsapp.checks.token")} />
                <Check ok={!!status.phoneNumberIdMasked} label={`${t("whatsapp.checks.phoneId")} ${status.phoneNumberIdMasked ?? ""}`} />
                <Check ok={!!status.businessAccountIdMasked} label={`${t("whatsapp.checks.waba")} ${status.businessAccountIdMasked ?? ""}`} />
                <Check ok={status.hasAppSecret} label={t("whatsapp.checks.appSecret")} />
                <Check ok={status.hasVerifyToken} label={t("whatsapp.checks.verifyToken")} />
                <Check ok={status.webhook.verified} label={`${t("whatsapp.checks.webhook")}${status.webhook.lastEventAt ? ` · ${formatRelative(new Date(status.webhook.lastEventAt), locale)}` : ""}`} />
                <Check ok={status.templates.approved > 0} label={t("whatsapp.checks.templates", { approved: status.templates.approved, total: status.templates.total })} />
              </ul>
            )}
            <p className="mt-3 text-xs text-muted-foreground">{t("whatsapp.secretsNote")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("whatsapp.webhookTitle")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input readOnly value={webhookUrl} aria-label={t("whatsapp.webhookTitle")} className="font-mono text-xs" />
              <Button variant="outline" size="icon" aria-label={t("common.copy")} onClick={() => navigator.clipboard.writeText(webhookUrl).then(() => toast.success(t("common.copied")), () => toast.error(t("common.copyFailed")))}><CopyIcon /></Button>
            </div>
            <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
              {[1, 2, 3, 4, 5].map((n) => <li key={n}>{t(`whatsapp.setup.${n}` as never)}</li>)}
            </ol>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle>{t("whatsapp.failedTitle")}</CardTitle></CardHeader>
        <CardContent>
          {(failed.data ?? []).length === 0 ? <EmptyState size="compact" icon={CheckCircle2Icon} title={t("whatsapp.noFailed")} /> : (
            <ul className="divide-y divide-border">{(failed.data ?? []).map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="min-w-0 flex-1"><span className="font-medium">{m.to ? formatPhone(m.to) : ""}</span> · {m.templateName ?? m.kind} · <span className="text-destructive">{m.error?.message}</span></span>
                <span className="text-xs text-muted-foreground">{t("whatsapp.attempts", { n: m.attempts })}</span>
                <CommandButton command="retryWhatsAppMessage" input={{ messageId: m.id }} label={t("whatsapp.retry")} success={t("whatsapp.retried")} />
              </li>
            ))}</ul>
          )}
        </CardContent>
      </Card>
      <LiveTable
        state={jobs}
        csvName="notification-jobs"
        searchText={(j) => `${j.event} ${j.recipientPhone ?? ""} ${j.lastError ?? ""}`}
        statusFilter={{ label: t("common.status"), options: ["PENDING", "PROCESSING", "SENT", "FAILED", "SKIPPED"].map((s) => ({ value: s, label: t(`status.job.${s}` as never) })), get: (j) => j.status }}
        empty={{ icon: SendIcon, title: t("whatsapp.noJobs") }}
        columns={[
          { id: "created", header: t("fields.date"), cell: (j) => (j.createdAt ? formatDateTime(j.createdAt.toDate(), locale) : ""), value: (j) => j.createdAt?.toMillis?.() ?? 0, sortable: true },
          { id: "event", header: t("whatsapp.event"), cell: (j) => t(`events.${j.event}`), value: (j) => j.event },
          { id: "to", header: t("whatsapp.recipient"), cell: (j) => (j.recipientPhone ? formatPhone(j.recipientPhone) : "—"), value: (j) => j.recipientPhone ?? "" },
          { id: "status", header: t("common.status"), cell: (j) => <JobStatusBadge status={j.status} />, value: (j) => j.status, sortable: true },
          { id: "reason", header: t("whatsapp.reason"), cell: (j) => <span className="block max-w-sm truncate text-xs text-muted-foreground" title={j.lastError ?? ""}>{j.lastError ?? ""}</span>, value: (j) => j.lastError ?? "" },
        ]}
      />
    </PortalPage>
  );
}

/** One-click setup: installs, submits to Meta and syncs every message template. Also runs by itself. */
function AutoSetupCard({ status, onDone }: { status: WaStatus | null; onDone: () => void }) {
  const { t, locale } = useI18n();
  if (!status) return null;
  const tp = status.templates;
  const allApproved = tp.total > 0 && tp.approved === tp.total;
  const failed = status.autoSetup?.failed ?? [];
  return (
    <Card data-testid="whatsapp-auto-setup">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>{t("whatsapp.auto.title")}</CardTitle>
          <CardDescription>{status.configured ? t("whatsapp.auto.hint") : t("whatsapp.auto.needsSettings")}</CardDescription>
        </div>
        {status.configured ? (
          <CommandButton command="autoSetupWhatsApp" input={{}} label={allApproved ? t("whatsapp.auto.recheck") : t("whatsapp.auto.run")} success={t("whatsapp.auto.done")} variant={allApproved ? "outline" : "default"} testId="whatsapp-auto-setup-run" onDone={onDone} />
        ) : null}
      </CardHeader>
      {status.configured ? (
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label={t("whatsapp.auto.approved")} value={`${tp.approved}/${tp.total}`} icon={CheckCircle2Icon} tone="green" />
            <StatCard label={t("whatsapp.auto.pending")} value={tp.pending ?? 0} icon={RefreshCwIcon} tone="blue" />
            <StatCard label={t("whatsapp.auto.notSubmitted")} value={tp.notSubmitted ?? 0} icon={SendIcon} tone="navy" />
            <StatCard label={t("whatsapp.auto.rejected")} value={tp.rejected ?? 0} icon={AlertOctagonIcon} tone="amber" />
          </div>
          {status.autoSetup?.webhook && status.autoSetup.webhook !== "skipped" ? (
            <p className={cn("text-xs", ["connected", "already_verified"].includes(status.autoSetup.webhook) ? "text-success" : "text-destructive")}>
              {["connected", "already_verified"].includes(status.autoSetup.webhook) ? t("whatsapp.auto.webhookOk") : t("whatsapp.auto.webhookFailed", { reason: status.autoSetup.webhook })}
            </p>
          ) : null}
          {status.autoSetup?.lastRunAt ? <p className="text-xs text-muted-foreground">{t("whatsapp.auto.lastRun", { when: formatRelative(new Date(status.autoSetup.lastRunAt), locale) })}</p> : null}
          {failed.length ? (
            <ul className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive" role="alert">
              {failed.slice(0, 6).map((f) => <li key={f.template}><span className="font-medium">{f.template}:</span> {f.error}</li>)}
            </ul>
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}

/* ================================== inbox ================================== */

export function AdminInbox() {
  const { t, locale } = useI18n();
  const { ready } = useReady();
  const convs = useLiveCollection<WhatsAppConversationDoc>(ready ? "whatsappConversations" : null, [orderBy("lastMessageAt", "desc")], [ready], 300);
  const templates = useLiveCollection<WhatsAppTemplateDoc>(ready ? "whatsappTemplates" : null, [where("approvalStatus", "==", "APPROVED")], [ready]);
  const staff = useLiveCollection<StaffProfile>(ready ? "staffProfiles" : null, [], [ready]);
  const [filter, setFilter] = useState<"all" | "unread" | "open" | "resolved">("all");
  const [q, setQ] = useState("");
  const [activeId, setActiveId] = useState<string | null>(() => (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("c") : null));
  const list = (convs.data ?? []).filter((c) => (filter === "all" || (filter === "unread" ? c.unreadCount > 0 : c.status === filter)) && `${c.phone} ${c.customerName ?? ""} ${c.lastMessagePreview ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const active = (convs.data ?? []).find((c) => c.id === activeId) ?? null;
  const thread = useLiveCollection<WhatsAppMessageDoc>(ready && activeId ? "whatsappMessages" : null, [where("conversationId", "==", activeId ?? "-"), orderBy("createdAt", "asc")], [ready, activeId], 500);
  const notes = useLiveCollection<{ note: string; actor: { name: string }; at?: { toDate(): Date } }>(ready && activeId ? `whatsappConversations/${activeId}/notes` : null, [orderBy("at", "desc")], [ready, activeId], 50);
  const send = useCommand("sendWhatsAppMessage", { success: t("inbox.sent") });
  const markRead = useCommand("conversationAction", { silent: true });
  const [text, setText] = useState("");
  const [templateId, setTemplateId] = useState<string>("");
  const [vars, setVars] = useState<string[]>([]);
  const template = (templates.data ?? []).find((x) => x.id === templateId);
  const windowOpen = active ? isServiceWindowOpen(active.lastInboundAt ? active.lastInboundAt.toDate() : null) : false;
  useEffect(() => {
    if (active && active.unreadCount > 0) void markRead.run({ conversationId: active.id, action: "mark_read" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mark read when opened
  }, [activeId]);
  const submit = async () => {
    if (!active) return;
    const res = await send.run(template ? { conversationId: active.id, templateId: template.id, variables: vars, clientRequestId: newRequestId() } : { conversationId: active.id, text, clientRequestId: newRequestId() });
    if (res.ok) {
      setText("");
      setTemplateId("");
      setVars([]);
    }
  };
  return (
    <PortalPage title={t("nav.items.inbox")} description={t("inbox.description")}>
      <Card className="grid min-h-[600px] overflow-hidden md:grid-cols-[320px_1fr]" data-testid="inbox">
        <div className={cn("flex flex-col border-b border-border md:border-r md:border-b-0", active && "hidden md:flex")}>
          <div className="space-y-2 border-b border-border p-3">
            <Input placeholder={t("common.search")} aria-label={t("common.search")} value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="flex flex-wrap gap-1">{(["all", "unread", "open", "resolved"] as const).map((f) => <Button key={f} size="sm" variant={filter === f ? "default" : "ghost"} onClick={() => setFilter(f)}>{t(`inbox.filters.${f}`)}</Button>)}</div>
          </div>
          {list.length === 0 ? <EmptyState size="compact" icon={MessagesSquareIcon} title={t("inbox.empty")} description={t("inbox.emptyHint")} /> : (
            <ul className="scrollbar-thin flex-1 divide-y divide-border overflow-y-auto">
              {list.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(c.id)}
                    className={cn(
                      "w-full border-l-2 border-l-transparent px-3 py-2.5 text-left transition-colors duration-150 hover:bg-accent/70",
                      activeId === c.id && "border-l-primary bg-accent/80",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{c.customerName ?? formatPhone(c.phone)}</span>{c.unreadCount > 0 ? <Badge tone="accent" className="tabular-nums">{c.unreadCount}</Badge> : null}</div>
                    <p className="truncate text-xs text-muted-foreground">{c.lastMessagePreview ?? ""}</p>
                    <p className="text-[11px] text-muted-foreground">{c.lastMessageAt ? formatRelative(c.lastMessageAt.toDate(), locale) : ""}{c.optedOut ? ` · ${t("inbox.optedOut")}` : ""}{c.status === "resolved" ? ` · ${t("inbox.resolved")}` : ""}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {!active ? (
          <div className="hidden items-center justify-center bg-muted/30 md:flex"><p className="text-sm text-muted-foreground">{t("inbox.select")}</p></div>
        ) : (
          <div className="flex min-h-0 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="icon-sm" className="md:hidden" aria-label={t("common.back")} onClick={() => setActiveId(null)}>
                  <ArrowLeftIcon className="size-4" />
                </Button>
                <div><p className="font-semibold">{active.customerName ?? formatPhone(active.phone)}</p><p className="text-xs text-muted-foreground">{formatPhone(active.phone)} · {windowOpen ? t("inbox.windowOpen") : t("inbox.windowClosed")}</p></div>
              </div>
              <div className="flex flex-wrap gap-2">
                <ActionDialog command="conversationAction" title={t("inbox.assign")} triggerLabel={t("inbox.assign")} triggerVariant="outline" schema={S.conversationActionSchema} extra={{ conversationId: active.id, action: "assign" }} success={t("common.saved")} fields={[{ name: "assigneeUid", label: t("nav.items.staff"), type: "select", options: (staff.data ?? []).map((s) => ({ value: s.id, label: s.name })) }]} />
                <ActionDialog command="conversationAction" title={t("inbox.addNote")} triggerLabel={t("inbox.addNote")} triggerVariant="outline" schema={S.conversationActionSchema} extra={{ conversationId: active.id, action: "note" }} success={t("common.saved")} fields={[{ name: "note", label: t("common.notes"), type: "textarea", required: true }]} />
                <CommandButton command="conversationAction" input={{ conversationId: active.id, action: active.status === "resolved" ? "reopen" : "resolve" }} label={active.status === "resolved" ? t("inbox.reopen") : t("inbox.resolve")} success={t("common.saved")} />
                <CommandButton command="handleWhatsAppOptOut" input={{ phone: active.phone, action: active.optedOut ? "opt_in" : "opt_out", source: "admin_inbox" }} label={active.optedOut ? t("customers.optIn") : t("customers.optOut")} success={t("common.saved")} variant="ghost" confirm={t("customers.consentConfirm")} />
              </div>
            </div>
            <div className="scrollbar-thin flex-1 space-y-2.5 overflow-y-auto bg-muted/20 p-4" data-testid="thread">
              {(thread.data ?? []).map((m) => (
                <div key={m.id} className={cn("max-w-[82%] rounded-xl border px-3.5 py-2.5 text-sm shadow-xs sm:max-w-[75%]", m.direction === "outbound" ? "ml-auto border-primary/15 bg-primary-soft" : "border-border bg-card")}>
                  <p className="whitespace-pre-line">{m.body}</p>
                  <p className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">{m.createdAt ? formatDateTime(m.createdAt.toDate(), locale) : ""}{m.direction === "outbound" ? <MessageStatusBadge status={m.status} /> : null}{m.sentBy ? ` · ${m.sentBy.name}` : ""}</p>
                  {m.error ? <p className="text-[11px] text-destructive">{m.error.message}</p> : null}
                </div>
              ))}
              {(notes.data ?? []).length ? (
                <div className="mt-4 space-y-1 border-t border-dashed border-border pt-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase">{t("inbox.notes")}</p>
                  {(notes.data ?? []).map((n) => <p key={n.id} className="text-xs"><span className="font-medium">{n.actor?.name}:</span> {n.note}</p>)}
                </div>
              ) : null}
            </div>
            <div className="space-y-2 border-t border-border p-3">
              {active.optedOut ? <p className="text-xs text-destructive">{t("inbox.optedOutHint")}</p> : null}
              <Select value={templateId || "__text"} onValueChange={(v) => { setTemplateId(v === "__text" ? "" : v); setVars([]); }}>
                <SelectTrigger aria-label={t("inbox.messageType")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__text">{t("inbox.freeText")}</SelectItem>
                  {(templates.data ?? []).filter((x) => x.enabled).map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {template ? (
                <div className="grid gap-2 sm:grid-cols-2">{template.variables.map((v, i) => <Input key={v} placeholder={v} aria-label={v} value={vars[i] ?? ""} onChange={(e) => setVars((p) => { const n = [...p]; n[i] = e.target.value; return n; })} />)}</div>
              ) : (
                <Textarea rows={2} placeholder={windowOpen ? t("inbox.placeholder") : t("inbox.windowClosedHint")} aria-label={t("inbox.placeholder")} value={text} disabled={!windowOpen || active.optedOut} onChange={(e) => setText(e.target.value)} />
              )}
              <div className="flex justify-end">
                <Button onClick={submit} disabled={send.pending || active.optedOut || (template ? vars.filter(Boolean).length !== template.variables.length : !text.trim() || !windowOpen)} data-testid="inbox-send"><SendIcon /> {t("inbox.send")}</Button>
              </div>
            </div>
          </div>
        )}
      </Card>
    </PortalPage>
  );
}

/* ================================ templates ================================ */

export function AdminTemplates() {
  const { t } = useI18n();
  const { ready } = useReady();
  const state = useLiveCollection<WhatsAppTemplateDoc>(ready ? "whatsappTemplates" : null, [orderBy("name")], [ready]);
  const fields = [
    { name: "name", label: t("templates.name"), type: "text" as const, required: true },
    { name: "metaName", label: t("templates.metaName"), type: "text" as const, required: true, description: t("templates.metaNameHint") },
    { name: "event", label: t("whatsapp.event"), type: "select" as const, options: NOTIFICATION_EVENTS.map((e) => ({ value: e, label: t(`events.${e}`) })) },
    { name: "language", label: t("fields.language"), type: "select" as const, required: true, options: SUPPORTED_LOCALES.map((l) => ({ value: l, label: LOCALE_NATIVE_NAMES[l] })) },
    { name: "category", label: t("fields.category"), type: "select" as const, required: true, options: WHATSAPP_TEMPLATE_CATEGORIES.map((c) => ({ value: c, label: c })) },
    { name: "header", label: t("templates.header"), type: "text" as const },
    { name: "body", label: t("templates.body"), type: "textarea" as const, required: true, wide: true, description: t("templates.bodyHint") },
    { name: "footer", label: t("templates.footer"), type: "text" as const },
    { name: "variablesCsv", label: t("templates.variables"), type: "text" as const, description: t("templates.variablesHint") },
    { name: "enabled", label: t("templates.enabled"), type: "switch" as const },
  ];
  const toInput = (input: Record<string, unknown>) => ({ ...input, variables: String(input.variablesCsv ?? "").split(",").map((x) => x.trim()).filter(Boolean), variablesCsv: undefined });
  return (
    <PortalPage title={t("nav.items.messageTemplates")} description={t("templates.description")} actions={
      <>
        <CommandButton command="autoSetupWhatsApp" input={{}} label={t("whatsapp.auto.run")} success={t("whatsapp.auto.done")} testId="install-templates" />
        <TemplateDialog title={t("templates.add")} fields={fields} map={toInput} initial={{ language: "en", category: "UTILITY", enabled: true }} />
      </>
    }>
      <p className="text-xs text-muted-foreground">{t("templates.approvalNote")}</p>
      <LiveTable
        testId="templates-table"
        state={state}
        searchText={(x) => `${x.name} ${x.metaName} ${x.event ?? ""}`}
        statusFilter={{ label: t("common.status"), options: ["NOT_SUBMITTED", "PENDING", "APPROVED", "REJECTED", "PAUSED", "DISABLED"].map((s) => ({ value: s, label: t(`status.template.${s}` as never) })), get: (x) => x.approvalStatus }}
        empty={{ icon: FileTextIcon, title: t("templates.none") }}
        columns={[
          { id: "name", header: t("templates.name"), cell: (x) => <div><p className="font-medium">{x.name}</p><p className="font-mono text-xs text-muted-foreground">{x.metaName}</p></div>, value: (x) => x.name, sortable: true },
          { id: "lang", header: t("fields.language"), cell: (x) => LOCALE_NATIVE_NAMES[x.language], value: (x) => x.language },
          { id: "event", header: t("whatsapp.event"), cell: (x) => (x.event ? t(`events.${x.event}`) : "—"), value: (x) => x.event ?? "" },
          { id: "body", header: t("templates.body"), cell: (x) => <span className="block max-w-md truncate" lang={x.language} title={x.body}>{x.body}</span>, value: (x) => x.body },
          { id: "status", header: t("common.status"), cell: (x) => <TemplateStatusBadge status={x.approvalStatus} />, value: (x) => x.approvalStatus, sortable: true },
          { id: "enabled", header: t("templates.enabled"), cell: (x) => (x.enabled ? t("common.yes") : t("common.no")), value: (x) => (x.enabled ? 1 : 0) },
          { id: "edit", header: t("common.actions"), cell: (x) => <TemplateDialog title={t("common.edit")} fields={fields} map={toInput} extra={{ templateId: x.id }} initial={{ ...x, variablesCsv: x.variables.join(", "), event: x.event ?? "", header: x.header ?? "", footer: x.footer ?? "" }} ghost /> },
        ]}
      />
    </PortalPage>
  );
}

function TemplateDialog({ title, fields, map, initial, extra, ghost }: { title: string; fields: Parameters<typeof ActionDialog>[0]["fields"]; map: (i: Record<string, unknown>) => Record<string, unknown>; initial?: Record<string, unknown>; extra?: Record<string, unknown>; ghost?: boolean }) {
  const { t } = useI18n();
  const schema = S.whatsappTemplateSchema.extend({ variablesCsv: S.z.string().optional() });
  return <ActionDialog command="upsertWhatsAppTemplate" title={title} triggerLabel={title} triggerVariant={ghost ? "ghost" : "default"} triggerSize={ghost ? "sm" : "default"} wide schema={schema} extra={extra} initial={initial} success={t("common.saved")} fields={fields} transform={map} />;
}
