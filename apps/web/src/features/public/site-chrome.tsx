"use client";

import {
  ArrowRightIcon,
  ClockIcon,
  ExternalLinkIcon,
  FacebookIcon,
  LaptopIcon,
  MailIcon,
  MapPinIcon,
  MenuIcon,
  MessageCircleIcon,
  PhoneIcon,
  ShieldCheckIcon,
  XIcon,
  YoutubeIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import { Button } from "@/components/ui/button";
import { BUSINESS_DEFAULTS, prettyPhone, resolveBusinessInfo, telHref, waHref } from "@/config/business";
import { useAuth } from "@/features/auth/auth-provider";
import { useI18n } from "@/lib/i18n/provider";
import type { PublicProfile } from "@/lib/public/profile";
import { PORTAL_HOME } from "@/lib/session/constants";
import { cn } from "@/lib/utils";

// Laptops, Refurbished, Gallery and Blog stay reachable from the footer.
const NAV_LINKS = [
  { href: "/", key: "site.nav.home" },
  { href: "/services", key: "site.nav.services" },
  { href: "/slot", key: "site.nav.bookRepair" },
  { href: "/track", key: "site.nav.track" },
  { href: "/reviews", key: "site.nav.reviews" },
  { href: "/about", key: "site.nav.about" },
  { href: "/contact", key: "site.nav.contact" },
] as const;

export function SiteLogo({ inverted = false }: { inverted?: boolean }) {
  return (
    <Link
      href="/"
      className="group flex min-w-0 items-center gap-2.5 whitespace-nowrap rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-accent text-brand-accent-foreground shadow-xs transition-transform duration-150 group-hover:scale-[1.03]">
        <LaptopIcon className="size-[18px]" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-col leading-none">
        <span className={cn("truncate text-sm font-semibold tracking-tight min-[380px]:text-[15px]", inverted ? "text-white" : "text-foreground")}>
          {BUSINESS_DEFAULTS.name}
        </span>
        <span className={cn("mt-0.5 text-[11px] font-medium", inverted ? "text-sidebar-muted" : "text-muted-foreground")}>
          Karimnagar
        </span>
      </span>
    </Link>
  );
}

export function SiteHeader() {
  const { t } = useI18n();
  const { status, profile } = useAuth();
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (fn: (o: boolean) => boolean) => setOpenOn(fn(open) ? pathname : null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const account =
    status === "signed_in" && profile && profile.role !== "customer"
      ? { href: PORTAL_HOME[profile.role], label: t("site.dashboard") }
      : null;

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-[background-color,border-color,box-shadow] duration-200",
        scrolled
          ? "border-border bg-background/92 shadow-xs backdrop-blur-lg"
          : "border-border/60 bg-background/95",
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
        <SiteLogo />
        <nav className="hidden items-center gap-1 rounded-full xl:flex" aria-label={t("site.nav.label")}>
          {NAV_LINKS.map((l) => {
            const active = l.href === "/" ? pathname === "/" : pathname === l.href || pathname.startsWith(`${l.href}/`);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-[color,background-color,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-primary-soft text-primary shadow-[inset_0_0_0_1px_rgb(8_117_225/0.15)]"
                    : "text-navy/80 hover:bg-primary-soft/60 hover:text-navy dark:text-muted-foreground dark:hover:text-foreground",
                )}
              >
                {t(l.key)}
              </Link>
            );
          })}
        </nav>
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <LanguageSwitcher compact />
          <span className="hidden min-[400px]:inline-flex"><ThemeSwitcher /></span>
          {account ? (
            <Button asChild variant="ghost" size="sm" className="hidden whitespace-nowrap sm:inline-flex">
              <Link href={account.href}>{account.label}</Link>
            </Button>
          ) : null}
          {account ? null : (
            <Button asChild className="press-effect hidden whitespace-nowrap rounded-full px-4 sm:inline-flex" data-testid="header-admin-login">
              <Link href="/login"><ShieldCheckIcon /> {t("site.nav.adminLogin")} <ArrowRightIcon className="size-3.5" /></Link>
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="size-11 xl:hidden"
            aria-label={t("site.nav.menu")}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <XIcon /> : <MenuIcon />}
          </Button>
        </div>
      </div>

      {open ? (
        <nav className="animate-tab-enter max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border bg-background px-4 pb-5 sm:px-6 xl:hidden" aria-label={t("site.nav.label")}>
          {NAV_LINKS.map((l) => {
            const active = l.href === "/" ? pathname === "/" : pathname === l.href || pathname.startsWith(`${l.href}/`);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block border-b border-border py-3 text-sm font-medium transition-colors",
                  active ? "text-primary" : "text-foreground",
                )}
              >
                {t(l.key)}
              </Link>
            );
          })}
          <div className="mt-4 flex items-center justify-between min-[400px]:hidden">
            <span className="text-sm text-muted-foreground">{t("shell.theme")}</span>
            <ThemeSwitcher />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button asChild variant="outline">
              <a href={telHref(BUSINESS_DEFAULTS.phones[0])}>
                <PhoneIcon /> {t("site.footer.callNow")}
              </a>
            </Button>
            <Button asChild variant="accent">
              <Link href="/slot">{t("site.bookSlot")}</Link>
            </Button>
          </div>
          {account ? (
            <Button asChild variant="ghost" className="mt-2 w-full">
              <Link href={account.href}>{account.label}</Link>
            </Button>
          ) : (
            <Button asChild className="mt-2 w-full" data-testid="mobile-admin-login">
              <Link href="/login"><ShieldCheckIcon /> {t("site.nav.adminLogin")}</Link>
            </Button>
          )}
        </nav>
      ) : null}
    </header>
  );
}

export function SiteFooter({ profile }: { profile: PublicProfile | null }) {
  const { t } = useI18n();
  const info = resolveBusinessInfo(profile);

  return (
    <footer className="border-t border-white/10 bg-[linear-gradient(180deg,#102447_0%,#0d1e3b_100%)] text-white/75">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div className="space-y-4">
          <SiteLogo inverted />
          <p className="max-w-sm text-sm leading-relaxed text-white/55">
            {info.tagline ?? "Specialist laptop repair, chip-level motherboard diagnostics, upgrades, and quality-checked refurbished laptops in Karimnagar, Telangana."}
          </p>
          <ul className="space-y-2.5 text-sm">
            <li className="flex gap-2.5">
              <MapPinIcon className="mt-0.5 size-4 shrink-0 text-brand-accent" />
              <div>
                <a href={info.mapUrl} target="_blank" rel="noreferrer" className="transition-colors hover:text-white">
                  {info.fullAddress}
                </a>
                {!info.shopNumberConfirmed ? (
                  <p className="mt-0.5 text-xs text-warning">Shop No. 10 / 11 — confirm exact shop number in Admin Settings.</p>
                ) : null}
              </div>
            </li>
            <li className="flex gap-2.5">
              <ClockIcon className="mt-0.5 size-4 shrink-0 text-brand-accent" />
              <span>{BUSINESS_DEFAULTS.hoursLabel}</span>
            </li>
            <li className="flex gap-2.5">
              <PhoneIcon className="mt-0.5 size-4 shrink-0 text-brand-accent" />
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {info.phones.map((num) => (
                  <a key={num} href={telHref(num)} className="tabular-nums transition-colors hover:text-white">
                    {prettyPhone(num)}
                  </a>
                ))}
              </div>
            </li>
            {info.email ? (
              <li className="flex gap-2.5">
                <MailIcon className="mt-0.5 size-4 shrink-0 text-brand-accent" />
                <a href={`mailto:${info.email}`} className="transition-colors hover:text-white">
                  {info.email}
                </a>
              </li>
            ) : null}
          </ul>
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium text-white/75">
            <a
              href={waHref(info.whatsappNumber, "Hello Rajesh Laptop Repairs, I need assistance with my laptop.")}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-white"
            >
              <MessageCircleIcon className="size-4 text-brand-accent" /> WhatsApp
            </a>
            <a href={info.youtubeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition-colors hover:text-white">
              <YoutubeIcon className="size-4 text-brand-accent" /> YouTube
            </a>
            {info.facebookUrl ? (
              <a href={info.facebookUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition-colors hover:text-white">
                <FacebookIcon className="size-4 text-brand-accent" /> {info.facebookName}
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-white/55">
                <FacebookIcon className="size-4" /> Facebook: {info.facebookName}
              </span>
            )}
            <a href={info.mapUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition-colors hover:text-white">
              Google Maps <ExternalLinkIcon className="size-3.5" />
            </a>
          </div>
        </div>

        <div>
          <p className="text-sm font-semibold text-white">{t("site.footer.explore")}</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link href="/services" className="transition-colors hover:text-white">{t("site.nav.services")}</Link></li>
            <li><Link href="/slot" className="transition-colors hover:text-white">{t("site.bookSlot")}</Link></li>
            <li><Link href="/track" className="transition-colors hover:text-white">{t("site.nav.track")}</Link></li>
            <li><Link href="/laptops" className="transition-colors hover:text-white">{t("site.nav.laptops")}</Link></li>
            <li><Link href="/refurbished" className="transition-colors hover:text-white">{t("site.nav.refurbished")}</Link></li>
            <li><Link href="/gallery" className="transition-colors hover:text-white">{t("site.nav.gallery")}</Link></li>
            <li><Link href="/reviews" className="transition-colors hover:text-white">{t("site.nav.reviews")}</Link></li>
            <li><Link href="/blog" className="transition-colors hover:text-white">{t("site.nav.blog")}</Link></li>
            <li><Link href="/about" className="transition-colors hover:text-white">{t("site.nav.about")}</Link></li>
            <li><Link href="/contact" className="transition-colors hover:text-white">{t("site.nav.contact")}</Link></li>
          </ul>
        </div>

        <div>
          <p className="text-sm font-semibold text-white">{t("site.footer.popularServices")}</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link href="/services/chip-level-motherboard-repair" className="transition-colors hover:text-white">Chip-Level Motherboard</Link></li>
            <li><Link href="/services/laptop-not-powering-on" className="transition-colors hover:text-white">Laptop Not Powering On</Link></li>
            <li><Link href="/services/laptop-screen-replacement" className="transition-colors hover:text-white">Screen Replacement</Link></li>
            <li><Link href="/services/battery-replacement" className="transition-colors hover:text-white">Battery Replacement</Link></li>
            <li><Link href="/services/ssd-hdd-upgrades" className="transition-colors hover:text-white">SSD &amp; HDD Upgrades</Link></li>
            <li><Link href="/services/macbook-repair" className="transition-colors hover:text-white">MacBook Repair</Link></li>
          </ul>
        </div>

        <div>
          <p className="text-sm font-semibold text-white">{t("site.footer.account")}</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link href="/login" className="transition-colors hover:text-white">{t("site.signIn")}</Link></li>
            <li className="pt-2"><Link href="/privacy" className="transition-colors hover:text-white">{t("site.nav.privacy")}</Link></li>
            <li><Link href="/terms" className="transition-colors hover:text-white">{t("site.nav.terms")}</Link></li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-white/55 sm:px-6">
          <p>© {new Date().getFullYear()} {info.businessName}, Karimnagar, Telangana.</p>
          <p>Customers never need an account — book or track repairs anytime.</p>
        </div>
      </div>
    </footer>
  );
}
