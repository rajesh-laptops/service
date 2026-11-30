"use client";

import {
  ArrowLeftIcon,
  ClipboardListIcon,
  MailIcon,
  MapPinIcon,
  MessageCircleIcon,
  PhoneIcon,
  UserXIcon,
} from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { PhaseBadge } from "@/components/feedback/phase-badge";
import { ServiceStatusBadge } from "@/components/feedback/status-badge";
import { PageContainer } from "@/components/layouts/page-container";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip } from "@/components/ui/tooltip";
import { useDataSource } from "@/hooks/use-data-source";
import { useAsyncResource } from "@/lib/data/use-async-resource";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/provider";
import { formatDate, formatPhone } from "@/lib/utils/format";
import { getCustomer, listCustomerServiceJobs } from "../api/customers-repository";

function ContactRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof PhoneIcon;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-[13px] font-medium break-words">{value}</p>
      </div>
    </div>
  );
}

export function CustomerProfileScreen({ customerId }: { customerId: string }) {
  const { t, locale } = useI18n();
  const source = useDataSource();
  const resource = useAsyncResource(async () => {
    const [customer, jobs] = await Promise.all([
      getCustomer(source, customerId),
      listCustomerServiceJobs(source, customerId),
    ]);
    return { customer, jobs };
  }, [source, customerId]);

  const back = (
    <Button asChild variant="ghost" size="sm" className="-ml-2 self-start">
      <Link href="/admin/customers">
        <ArrowLeftIcon /> {t("customers.backToCustomers")}
      </Link>
    </Button>
  );

  if (resource.status === "loading") {
    return (
      <PageContainer>
        {back}
        <LoadingSkeleton variant="page" />
      </PageContainer>
    );
  }
  if (resource.status === "error") {
    return (
      <PageContainer>
        {back}
        <Card>
          <ErrorState onRetry={resource.reload} />
        </Card>
      </PageContainer>
    );
  }
  const { customer, jobs } = resource.data;
  if (!customer) {
    return (
      <PageContainer>
        {back}
        <Card>
          <EmptyState
            icon={UserXIcon}
            title={t("errors.recordNotFoundTitle")}
            description={t("errors.recordNotFoundDescription")}
          />
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {back}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar name={customer.name} className="size-14" fallbackClassName="text-base" />
            <div>
              <h1 className="text-xl font-semibold tracking-tight" data-testid="customer-name">
                {customer.name}
              </h1>
              <p className="text-sm text-muted-foreground">
                {customer.displayId} ·{" "}
                {t("customers.customerSince", { date: formatDate(customer.createdAt, locale) })}
              </p>
            </div>
          </div>
          <Tooltip content={t("customers.whatsappPending")}>
            <span tabIndex={0} className="self-start rounded-md sm:self-auto">
              <Button variant="outline" disabled aria-disabled="true">
                <MessageCircleIcon /> {t("customers.messageOnWhatsapp")}
                <PhaseBadge phase={4} />
              </Button>
            </span>
          </Tooltip>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{t("customers.contactDetails")}</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border pt-2">
            <ContactRow
              icon={PhoneIcon}
              label={t("common.phone")}
              value={formatPhone(customer.phone)}
            />
            <ContactRow
              icon={MailIcon}
              label={t("common.email")}
              value={customer.email ?? t("common.notSet")}
            />
            <ContactRow
              icon={MapPinIcon}
              label={t("common.address")}
              value={customer.address ?? t("common.notSet")}
            />
            <div className="flex items-center justify-between py-2.5 text-[13px]">
              <span className="text-muted-foreground">{t("customers.preferredLanguage")}</span>
              <Badge tone="outline">{LOCALE_NATIVE_NAMES[customer.preferredLocale]}</Badge>
            </div>
            <div className="flex items-center justify-between py-2.5 text-[13px]">
              <span className="text-muted-foreground">{t("customers.whatsappOptIn")}</span>
              <Badge tone={customer.whatsappOptIn ? "success" : "neutral"}>
                {customer.whatsappOptIn ? t("customers.optedIn") : t("customers.optedOut")}
              </Badge>
            </div>
            <p className="pt-3 text-xs text-muted-foreground">{t("customers.privacyNote")}</p>
          </CardContent>
        </Card>
        <Card className="overflow-hidden lg:col-span-2">
          <CardHeader className="pb-4">
            <CardTitle>{t("customers.serviceHistory")}</CardTitle>
          </CardHeader>
          {jobs.length === 0 ? (
            <EmptyState
              size="compact"
              icon={ClipboardListIcon}
              title={t("customers.serviceHistoryEmpty")}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("services.columns.id")}</TableHead>
                  <TableHead>{t("services.laptop")}</TableHead>
                  <TableHead>{t("services.columns.status")}</TableHead>
                  <TableHead>{t("services.columns.registeredAt")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobs.map((j) => (
                  <TableRow key={j.id}>
                    <TableCell className="font-mono text-[12.5px]">{j.displayId}</TableCell>
                    <TableCell>
                      {j.laptop.brand} {j.laptop.model}
                    </TableCell>
                    <TableCell>
                      <ServiceStatusBadge status={j.status} />
                    </TableCell>
                    <TableCell>{formatDate(j.registeredAt, locale)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>
    </PageContainer>
  );
}
