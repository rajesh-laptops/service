"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { can, PERMISSIONS } from "@lsc/business-rules";
import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE, SUPPORTED_LOCALES, USER_ROLES } from "@lsc/constants";
import {
  businessProfileSchema,
  workingHoursSchema,
  type BusinessProfileInput,
} from "@lsc/validation";
import {
  CheckIcon,
  ClockIcon,
  Code2Icon,
  DatabaseIcon,
  ImageIcon,
  MessageCircleIcon,
  MinusIcon,
  ServerIcon,
  UploadIcon,
} from "lucide-react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { useTheme } from "@/components/providers/theme-provider";
import { THEME_META } from "@/components/navigation/theme-switcher";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingSkeleton } from "@/components/feedback/loading-skeleton";
import { FormError } from "@/components/forms/form-field";
import { FormField } from "@/components/forms/form-field";
import { PhoneInput } from "@/components/forms/phone-input";
import { SelectInput } from "@/components/forms/select-input";
import { TextInput } from "@/components/forms/text-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useApiSubmit } from "@/hooks/use-api-submit";
import { useAsyncResource } from "@/lib/data/use-async-resource";
import { LOCALE_NATIVE_NAMES } from "@/lib/i18n/config";
import { useI18n, useTranslation } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { THEMES } from "@/lib/theme/config";
import { cn } from "@/lib/utils";
import { fetchHealth, saveBusinessProfile } from "../api/settings-repository";

/* ----------------------------- business profile ----------------------------- */

const PROFILE_DEFAULTS: BusinessProfileInput = {
  businessName: "",
  legalName: "",
  phone: "",
  email: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
  gstin: "",
  defaultLocale: "en",
  timezone: DEFAULT_TIMEZONE,
  currency: DEFAULT_CURRENCY,
};

export function BusinessProfileSection() {
  const t = useTranslation();
  const form = useForm<BusinessProfileInput>({
    resolver: zodResolver(businessProfileSchema),
    defaultValues: PROFILE_DEFAULTS,
    mode: "onTouched",
  });
  const { submit, submitting } = useApiSubmit(saveBusinessProfile, {
    successMessage: t("forms.saved"),
  });
  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((v) => submit(v))}
      className="space-y-6"
      data-testid="business-profile-form"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div
          className="flex size-20 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/50 text-muted-foreground"
          aria-label={t("settings.business.logo")}
          role="img"
        >
          <ImageIcon className="size-7" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-medium">{t("settings.business.logo")}</p>
          <p className="text-xs text-muted-foreground">{t("settings.business.logoHelp")}</p>
          <Button type="button" variant="outline" size="sm" disabled>
            <UploadIcon /> {t("settings.business.uploadLogo")}
          </Button>
        </div>
      </div>
      <Separator />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput
          control={form.control}
          name="businessName"
          label={t("settings.business.businessName")}
          required
          autoComplete="organization"
        />
        <TextInput
          control={form.control}
          name="legalName"
          label={t("settings.business.legalName")}
        />
      </div>
      <fieldset className="space-y-4">
        <legend className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {t("settings.business.contactDetails")}
        </legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <PhoneInput
            control={form.control}
            name="phone"
            label={t("settings.business.phone")}
            required
          />
          <TextInput
            control={form.control}
            name="email"
            label={t("settings.business.email")}
            type="email"
            required
            autoComplete="email"
          />
        </div>
        <TextInput
          control={form.control}
          name="address"
          label={t("settings.business.address")}
          required
          autoComplete="street-address"
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextInput
            control={form.control}
            name="city"
            label={t("settings.business.city")}
            required
          />
          <TextInput
            control={form.control}
            name="state"
            label={t("settings.business.state")}
            required
          />
          <TextInput
            control={form.control}
            name="pincode"
            label={t("settings.business.pincode")}
            required
            inputMode="numeric"
            maxLength={6}
          />
        </div>
        <TextInput
          control={form.control}
          name="gstin"
          label={t("settings.business.gstin")}
          className="sm:max-w-xs"
        />
      </fieldset>
      <fieldset className="space-y-4">
        <legend className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {t("settings.business.regionalDefaults")}
        </legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectInput
            control={form.control}
            name="defaultLocale"
            label={t("settings.business.defaultLanguage")}
            required
            options={SUPPORTED_LOCALES.map((l) => ({ value: l, label: LOCALE_NATIVE_NAMES[l] }))}
          />
          <FormField
            label={t("settings.business.timezone")}
            required
            description={t("settings.business.fixedValue")}
            id="tz"
          >
            <Input id="tz" readOnly value={`${DEFAULT_TIMEZONE} (IST, UTC+05:30)`} />
          </FormField>
          <FormField
            label={t("settings.business.currency")}
            required
            description={t("settings.business.fixedValue")}
            id="currency"
          >
            <Input id="currency" readOnly value={`${DEFAULT_CURRENCY} (₹)`} />
          </FormField>
        </div>
      </fieldset>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={() => form.reset(PROFILE_DEFAULTS)}>
          {t("common.reset")}
        </Button>
        <Button type="submit" disabled={submitting} data-testid="business-profile-submit">
          {submitting ? t("common.saving") : t("common.saveChanges")}
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------- working hours ------------------------------ */

const hoursFormSchema = z.object({ days: workingHoursSchema });
type HoursForm = z.input<typeof hoursFormSchema>;
const DEFAULT_HOURS: HoursForm = {
  days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: day !== 0, from: "09:30", to: "19:30" })),
};

export function WorkingHoursSection() {
  const { t, tm } = useI18n();
  const form = useForm<HoursForm>({
    resolver: zodResolver(hoursFormSchema),
    defaultValues: DEFAULT_HOURS,
  });
  const { fields } = useFieldArray({ control: form.control, name: "days" });
  const days = useWatch({ control: form.control, name: "days" });
  const onValid = () =>
    toast.info(t("forms.validationPassed"), { description: t("settings.validationOnlyNote") });
  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onValid)}
      className="space-y-4"
      data-testid="working-hours-form"
    >
      <ul className="divide-y divide-border rounded-lg border border-border">
        {fields.map((field, i) => {
          const open = days[i]?.open ?? false;
          const dayLabel = t(`settings.workingHours.days.${field.day}` as TranslationKey);
          const err =
            form.formState.errors.days?.[i]?.to?.message ??
            form.formState.errors.days?.[i]?.from?.message;
          return (
            <li
              key={field.id}
              className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center"
            >
              <div className="flex w-44 items-center gap-3">
                <Switch
                  checked={open}
                  onCheckedChange={(v) => form.setValue(`days.${i}.open`, v, { shouldDirty: true })}
                  aria-label={`${dayLabel}: ${open ? t("settings.workingHours.open") : t("settings.workingHours.closed")}`}
                />
                <span className="text-sm font-medium">{dayLabel}</span>
              </div>
              {open ? (
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <Input
                    type="time"
                    className="w-32"
                    aria-label={`${dayLabel} ${t("common.from")}`}
                    {...form.register(`days.${i}.from`)}
                    aria-invalid={!!err || undefined}
                  />
                  <span className="text-xs text-muted-foreground">–</span>
                  <Input
                    type="time"
                    className="w-32"
                    aria-label={`${dayLabel} ${t("common.to")}`}
                    {...form.register(`days.${i}.to`)}
                    aria-invalid={!!err || undefined}
                  />
                  {err ? <FormError message={tm(err) ?? err} /> : null}
                </div>
              ) : (
                <Badge tone="neutral">{t("settings.workingHours.closed")}</Badge>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex justify-end">
        <Button type="submit" data-testid="working-hours-submit">
          <ClockIcon /> {t("common.saveChanges")}
        </Button>
      </div>
    </form>
  );
}

/* ----------------------------- language & theme ---------------------------- */

function ChoiceCard({
  selected,
  onSelect,
  title,
  subtitle,
  icon,
  lang,
  testId,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  subtitle: string;
  icon?: React.ReactNode;
  lang?: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      data-testid={testId}
      className={cn(
        "relative flex items-start gap-3 rounded-lg border p-4 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        selected
          ? "border-primary bg-primary-soft/50 ring-1 ring-primary"
          : "border-border hover:bg-accent",
      )}
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold" lang={lang}>
          {title}
        </span>
        <span className="block text-xs text-muted-foreground">{subtitle}</span>
      </span>
      {selected ? <CheckIcon className="size-4 text-primary" aria-hidden="true" /> : null}
    </button>
  );
}

export function LanguageSection() {
  const { t, locale, setLocale } = useI18n();
  return (
    <div
      role="radiogroup"
      aria-label={t("settings.sections.language")}
      className="grid gap-3 sm:grid-cols-3"
    >
      {SUPPORTED_LOCALES.map((l) => (
        <ChoiceCard
          key={l}
          lang={l}
          testId={`settings-locale-${l}`}
          selected={locale === l}
          title={LOCALE_NATIVE_NAMES[l]}
          subtitle={t(`locales.${l}`)}
          onSelect={() => {
            if (l === locale) return;
            setLocale(l);
            toast.success(t("settings.languageChanged", { language: LOCALE_NATIVE_NAMES[l] }));
          }}
        />
      ))}
    </div>
  );
}

export function ThemeSection() {
  const t = useTranslation();
  const { theme, setTheme } = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label={t("settings.sections.theme")}
      className="grid gap-3 sm:grid-cols-3"
    >
      {THEMES.map((value) => {
        const { icon: Icon, labelKey } = THEME_META[value];
        return (
          <ChoiceCard
            key={value}
            testId={`settings-theme-${value}`}
            selected={theme === value}
            title={t(labelKey)}
            subtitle={t(`settings.themeDescriptions.${value}`)}
            icon={<Icon className="mt-0.5 size-5 text-muted-foreground" aria-hidden="true" />}
            onSelect={() => {
              if (value === theme) return;
              setTheme(value);
              toast.success(t("settings.themeChanged", { theme: t(labelKey) }));
            }}
          />
        );
      })}
    </div>
  );
}

/* ------------------------------- permissions -------------------------------- */

export function PermissionsSection() {
  const t = useTranslation();
  const roleLabel: Record<(typeof USER_ROLES)[number], string> = {
    admin: t("shell.administrator"),
    staff: t("nav.items.staff"),
    dealer: t("nav.items.dealers"),
    customer: t("nav.items.customers"),
  };
  return (
    <div
      className="overflow-hidden rounded-lg border border-border"
      data-testid="permissions-matrix"
    >
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>{t("settings.permissions.permission")}</TableHead>
            {USER_ROLES.map((r) => (
              <TableHead key={r} className="text-center">
                {roleLabel[r]}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {PERMISSIONS.map((p) => (
            <TableRow key={p}>
              <TableCell className="font-mono text-xs">{p}</TableCell>
              {USER_ROLES.map((r) => (
                <TableCell key={r} className="text-center">
                  {can(r, p) ? (
                    <CheckIcon
                      className="mx-auto size-4 text-success"
                      aria-label={t("settings.permissions.allowed")}
                    />
                  ) : (
                    <MinusIcon
                      className="mx-auto size-4 text-muted-foreground/50"
                      aria-label={t("settings.permissions.denied")}
                    />
                  )}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/* ------------------------------- integrations ------------------------------- */

function IntegrationRow({
  icon: Icon,
  name,
  ok,
  detail,
}: {
  icon: typeof ServerIcon;
  name: string;
  ok: boolean;
  detail?: string;
}) {
  const t = useTranslation();
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="flex size-9 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{name}</p>
        {detail ? <p className="truncate text-xs text-muted-foreground">{detail}</p> : null}
      </div>
      <Badge tone={ok ? "success" : "neutral"}>
        {ok ? t("settings.integrations.configured") : t("settings.integrations.notConfigured")}
      </Badge>
    </li>
  );
}

export function IntegrationsSection() {
  const t = useTranslation();
  const health = useAsyncResource(async () => {
    const res = await fetchHealth();
    if (!res.ok) throw new Error(res.error.message);
    return res.data;
  }, []);
  if (health.status === "loading") return <LoadingSkeleton rows={4} />;
  if (health.status === "error")
    return (
      <ErrorState
        description={t("settings.integrations.statusLoadFailed")}
        onRetry={health.reload}
      />
    );
  const h = health.data;
  return (
    <div className="space-y-4" data-testid="integrations-status">
      <ul className="divide-y divide-border rounded-lg border border-border">
        <IntegrationRow
          icon={Code2Icon}
          name={t("settings.integrations.firebaseClient")}
          ok={h.firebase.clientConfigured}
          detail={
            h.firebase.projectId
              ? `${t("settings.integrations.projectId")}: ${h.firebase.projectId}`
              : "NEXT_PUBLIC_FIREBASE_*"
          }
        />
        <IntegrationRow
          icon={ServerIcon}
          name={t("settings.integrations.firebaseAdmin")}
          ok={h.firebase.adminConfigured}
          detail="FIREBASE_SERVICE_ACCOUNT_JSON · FIREBASE_ADMIN_*"
        />
        <IntegrationRow
          icon={DatabaseIcon}
          name={t("settings.integrations.emulators")}
          ok={h.firebase.emulator}
          detail={
            h.firebase.emulator
              ? t("settings.integrations.enabled")
              : t("settings.integrations.disabled")
          }
        />
        <IntegrationRow
          icon={MessageCircleIcon}
          name={t("settings.integrations.whatsapp")}
          ok={h.whatsappConfigured}
          detail="WHATSAPP_* (server secrets)"
        />
      </ul>
      <p className="text-xs text-muted-foreground">
        {t("settings.integrations.environment")}: <span className="font-mono">{h.environment}</span>
      </p>
    </div>
  );
}

/* -------------------------------- reserved ---------------------------------- */

export function ReservedSection({
  descriptionKey,
  icon: Icon,
}: {
  descriptionKey: TranslationKey;
  icon: typeof ServerIcon;
}) {
  const t = useTranslation();
  return (
    <EmptyState
      size="compact"
      icon={Icon}
      title={t("common.comingSoon")}
      description={t(descriptionKey)}
      className="rounded-lg border border-dashed border-border"
    />
  );
}
