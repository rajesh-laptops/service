"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertOctagonIcon,
  BotIcon,
  CheckCheckIcon,
  CheckIcon,
  CopyIcon,
  FileTextIcon,
  HistoryIcon,
  InfoIcon,
  MessagesSquareIcon,
  SendIcon,
  ShieldCheckIcon,
  WebhookIcon,
  XCircleIcon,
  ZapIcon,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { DEFAULT_WHATSAPP_API_VERSION } from "@lsc/constants";
import { whatsappConfigSchema, type WhatsAppConfigInput } from "@lsc/validation";
import { ChartCard } from "@/components/dashboard/chart-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { PhaseBadge } from "@/components/feedback/phase-badge";
import { TextInput } from "@/components/forms/text-input";
import { FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConnectionStatus } from "@/components/whatsapp/connection-status";
import { TemplateCard } from "@/components/whatsapp/template-card";
import { WhatsAppOverviewCard } from "@/components/whatsapp/whatsapp-overview-card";
import { WHATSAPP_SECTIONS } from "@/config/whatsapp";
import { fetchHealth } from "@/features/settings/api/settings-repository";
import { useApiSubmit } from "@/hooks/use-api-submit";
import { useDataSource } from "@/hooks/use-data-source";
import { useAsyncResource } from "@/lib/data/use-async-resource";
import { useTranslation } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { listTemplates, saveWhatsAppConfig } from "../api/whatsapp-repository";
import { useWhatsAppStatus } from "../hooks/use-whatsapp-status";
import Link from "next/link";

function Phase4Note() {
  const t = useTranslation();
  return (
    <p className="flex items-center gap-2 text-xs text-muted-foreground">
      <InfoIcon className="size-3.5 shrink-0" aria-hidden="true" /> {t("whatsapp.phase4Note")}
    </p>
  );
}

export function OverviewSection() {
  const t = useTranslation();
  const status = useWhatsAppStatus();
  const noMsgs = t("whatsapp.stats.noMessages");
  return (
    <div className="space-y-6">
      <section
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        aria-label={t("whatsapp.sections.overview")}
      >
        <WhatsAppOverviewCard
          label={t("whatsapp.stats.sent")}
          value={0}
          icon={SendIcon}
          tone="blue"
          hint={noMsgs}
        />
        <WhatsAppOverviewCard
          label={t("whatsapp.stats.delivered")}
          value={0}
          icon={CheckIcon}
          tone="navy"
          hint={noMsgs}
        />
        <WhatsAppOverviewCard
          label={t("whatsapp.stats.read")}
          value={0}
          icon={CheckCheckIcon}
          tone="green"
          hint={noMsgs}
        />
        <WhatsAppOverviewCard
          label={t("whatsapp.stats.failed")}
          value={0}
          icon={XCircleIcon}
          tone="amber"
          hint={noMsgs}
        />
      </section>
      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard className="xl:col-span-2" title={t("whatsapp.sections.connection")}>
          <ConnectionStatus resource={status} />
        </ChartCard>
        <ChartCard title={t("whatsapp.title")} contentClassName="grid gap-1">
          {WHATSAPP_SECTIONS.filter((s) => s.slug !== "overview").map((s) => {
            const Icon = s.icon;
            return (
              <Link
                key={s.slug}
                href={s.href}
                className="flex items-center gap-3 rounded-md px-2 py-2 text-[13px] font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <Icon className="size-4 text-muted-foreground" aria-hidden="true" /> {t(s.labelKey)}
              </Link>
            );
          })}
        </ChartCard>
      </div>
      <Phase4Note />
    </div>
  );
}

export function ConnectionSection() {
  const t = useTranslation();
  const status = useWhatsAppStatus();
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{t("whatsapp.sections.connection")}</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <ConnectionStatus resource={status} />
      </CardContent>
    </Card>
  );
}

export function ConfigurationSection() {
  const t = useTranslation();
  const status = useWhatsAppStatus();
  const form = useForm<WhatsAppConfigInput>({
    resolver: zodResolver(whatsappConfigSchema),
    defaultValues: {
      phoneNumberId: "",
      businessAccountId: "",
      apiVersion: DEFAULT_WHATSAPP_API_VERSION,
    },
    mode: "onTouched",
  });
  const { submit, submitting } = useApiSubmit(saveWhatsAppConfig, {
    successMessage: t("forms.saved"),
  });
  const webhook =
    status.status === "success"
      ? status.data.webhook.verified
        ? t("whatsapp.webhookVerified")
        : t("whatsapp.webhookNotVerified")
      : t("whatsapp.checking");

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader>
          <div>
            <CardTitle>{t("whatsapp.sections.configuration")}</CardTitle>
            <CardDescription>{t("settings.validationOnlyNote")}</CardDescription>
          </div>
          <PhaseBadge phase={2} />
        </CardHeader>
        <CardContent>
          <form
            noValidate
            onSubmit={form.handleSubmit((v) => submit(v))}
            className="grid gap-4"
            data-testid="whatsapp-config-form"
          >
            <TextInput
              control={form.control}
              name="phoneNumberId"
              label={t("whatsapp.phoneNumberId")}
              description={t("whatsapp.phoneNumberIdHelp")}
              required
              inputMode="numeric"
              autoComplete="off"
            />
            <TextInput
              control={form.control}
              name="businessAccountId"
              label={t("whatsapp.businessAccountId")}
              description={t("whatsapp.businessAccountIdHelp")}
              required
              inputMode="numeric"
              autoComplete="off"
            />
            <TextInput
              control={form.control}
              name="apiVersion"
              label={t("whatsapp.apiVersion")}
              description={t("whatsapp.apiVersionHelp")}
              required
              autoComplete="off"
            />
            <FormField label={t("whatsapp.webhookStatus")} required id="webhook-status">
              <Input id="webhook-status" readOnly value={webhook} />
            </FormField>
            <div className="flex justify-end">
              <Button type="submit" disabled={submitting} data-testid="whatsapp-config-submit">
                {submitting ? t("common.saving") : t("whatsapp.validateAndSave")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      <Card className="h-fit border-success/30 bg-success-soft/40">
        <CardContent className="space-y-2">
          <div className="flex items-center gap-2 text-success-soft-foreground">
            <ShieldCheckIcon className="size-5" aria-hidden="true" />
            <p className="text-sm font-semibold">{t("whatsapp.tokenSecurityTitle")}</p>
          </div>
          <p className="text-[13px] text-muted-foreground">
            {t("whatsapp.tokenSecurityDescription")}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export function InboxSection() {
  const t = useTranslation();
  return (
    <Card className="grid min-h-[480px] overflow-hidden md:grid-cols-[320px_1fr]">
      <div className="border-b border-border md:border-r md:border-b-0">
        <div className="border-b border-border p-3">
          <Input placeholder={t("common.search")} aria-label={t("common.search")} disabled />
        </div>
        <EmptyState
          size="compact"
          icon={MessagesSquareIcon}
          title={t("whatsapp.inboxEmptyTitle")}
          description={t("whatsapp.inboxEmptyDescription")}
        />
      </div>
      <div className="hidden items-center justify-center bg-muted/30 md:flex">
        <p className="text-sm text-muted-foreground">{t("whatsapp.selectConversation")}</p>
      </div>
    </Card>
  );
}

export function TemplatesSection() {
  const t = useTranslation();
  const source = useDataSource();
  const templates = useAsyncResource(() => listTemplates(source), [source]);
  if (templates.status === "loading") return <LoadingSkeleton variant="cards" rows={3} />;
  if (templates.status === "error")
    return (
      <Card>
        <ErrorState onRetry={templates.reload} />
      </Card>
    );
  if (templates.data.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={FileTextIcon}
          title={t("whatsapp.templatesEmptyTitle")}
          description={t("whatsapp.templatesEmptyDescription")}
          action={<PhaseBadge phase={4} />}
        />
      </Card>
    );
  }
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {templates.data.map((tpl) => (
        <TemplateCard key={tpl.id} template={tpl} />
      ))}
    </div>
  );
}

const PLANNED: TranslationKey[] = [
  "whatsapp.automations.bookingConfirmed",
  "whatsapp.automations.jobReceived",
  "whatsapp.automations.waitingApproval",
  "whatsapp.automations.readyForCollection",
  "whatsapp.automations.delivered",
];

export function AutomationSection() {
  const t = useTranslation();
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <EmptyState
          icon={BotIcon}
          title={t("whatsapp.automationEmptyTitle")}
          description={t("whatsapp.automationEmptyDescription")}
          action={<PhaseBadge phase={4} />}
        />
      </Card>
      <ChartCard title={t("whatsapp.plannedAutomations")}>
        <ul className="space-y-2.5">
          {PLANNED.map((k) => (
            <li key={k} className="flex gap-2.5 text-[13px]">
              <ZapIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              {t(k)}
            </li>
          ))}
        </ul>
      </ChartCard>
    </div>
  );
}

function MessageLogTable({ failed }: { failed?: boolean }) {
  const t = useTranslation();
  return (
    <Card className="overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>{t("whatsapp.columns.recipient")}</TableHead>
            <TableHead>{t("whatsapp.columns.template")}</TableHead>
            <TableHead>{t("whatsapp.columns.status")}</TableHead>
            <TableHead>{t("whatsapp.columns.sentAt")}</TableHead>
            {failed ? <TableHead>{t("whatsapp.columns.error")}</TableHead> : null}
          </TableRow>
        </TableHeader>
      </Table>
      <EmptyState
        icon={failed ? AlertOctagonIcon : HistoryIcon}
        title={failed ? t("whatsapp.failedEmptyTitle") : t("whatsapp.historyEmptyTitle")}
        description={
          failed ? t("whatsapp.failedEmptyDescription") : t("whatsapp.historyEmptyDescription")
        }
      />
    </Card>
  );
}

export const HistorySection = () => <MessageLogTable />;
export const FailedSection = () => <MessageLogTable failed />;

export function WebhooksSection() {
  const t = useTranslation();
  const status = useWhatsAppStatus();
  const health = useAsyncResource(async () => {
    const res = await fetchHealth();
    return res.ok ? res.data : null;
  }, []);
  const projectId = health.status === "success" ? health.data?.firebase.projectId : null;
  const endpoint = projectId
    ? `https://asia-south1-${projectId}.cloudfunctions.net/whatsappWebhook`
    : null;

  const copy = async () => {
    if (!endpoint) return;
    try {
      await navigator.clipboard.writeText(endpoint);
      toast.success(t("common.copied"));
    } catch {
      toast.error(t("common.copyFailed"));
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader>
          <div>
            <CardTitle>{t("whatsapp.webhookEndpoint")}</CardTitle>
            <CardDescription>{t("whatsapp.webhookEndpointHelp")}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <Input
              readOnly
              value={endpoint ?? t("settings.integrations.notConfigured")}
              aria-label={t("whatsapp.webhookEndpoint")}
              className="font-mono text-[13px]"
            />
            <Button
              variant="outline"
              size="icon"
              onClick={copy}
              disabled={!endpoint}
              aria-label={t("common.copy")}
            >
              <CopyIcon />
            </Button>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-[13px]">
            <div className="rounded-lg border border-border p-3">
              <dt className="text-xs text-muted-foreground">{t("whatsapp.webhookStatus")}</dt>
              <dd className="mt-1 font-medium">
                {status.status === "success" && status.data.webhook.verified
                  ? t("whatsapp.webhookVerified")
                  : t("whatsapp.webhookNotVerified")}
              </dd>
            </div>
            <div className="rounded-lg border border-border p-3">
              <dt className="text-xs text-muted-foreground">{t("whatsapp.lastEvent")}</dt>
              <dd className="mt-1 font-medium">{t("whatsapp.never")}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <EmptyState
          size="compact"
          icon={WebhookIcon}
          title={t("whatsapp.webhookEventsEmptyTitle")}
          description={t("whatsapp.webhookEventsEmptyDescription")}
          action={<PhaseBadge phase={4} />}
        />
      </Card>
    </div>
  );
}
