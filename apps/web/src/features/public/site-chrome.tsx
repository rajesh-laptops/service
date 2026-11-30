"use client";

import { LaptopIcon, MailIcon, MapPinIcon, MenuIcon, MessageCircleIcon, PhoneIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LanguageSwitcher } from "@/components/navigation/language-switcher";
import { ThemeSwitcher } from "@/components/navigation/theme-switcher";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { useI18n } from "@/lib/i18n/provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { PORTAL_HOME } from "@/lib/session/constants";
import { cn } from "@/lib/utils";
import type { PublicProfile } from "@/lib/public/profile";

const LINKS: { href: string; key: TranslationKey }[] = [
  { href: "/services", key: "site.nav.services" },
  { href: "/reviews", key: "site.nav.reviews" },
  { href: "/track", key: "site.nav.track" },
  { href: "/about", key: "site.nav.about" },
  { href: "/contact", key: "site.nav.contact" },
];

export function SiteLogo({ inverted = false }: { inverted?: boolean }) {
  const { t } = useI18n();
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="flex size-9 items-center justify-center rounded-[10px] bg-gradient-to-br from-primary to-indigo-600 text-white shadow-md shadow-primary/30">
        <LaptopIcon className="size-[18px]" aria-hidden="true" />
      </span>
      <span className={cn("text-[15px] font-semibold tracking-tight", inverted ? "text-white" : "text-foreground")}>{t("app.name")}</span>
    </Link>
  );
}

export function SiteHeader() {
  const { t } = useI18n();
  const { status, profile } = useAuth();
  const pathname = usePathname();
  // The menu stays open only for the path it was opened on, so navigating closes it.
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
  // Customers never sign in; only a signed-in team member sees a dashboard link here.
  const account = status === "signed_in" && profile && profile.role !== "customer" ? { href: PORTAL_HOME[profile.role], label: t("site.dashboard") } : null;
  return (
    <header className={cn("sticky top-0 z-40 border-b transition-colors", scrolled ? "border-border bg-background/85 backdrop-blur-lg" : "border-transparent bg-background")}>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <SiteLogo />
        <nav className="hidden items-center gap-1 md:flex" aria-label={t("site.nav.label")}>
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={cn("rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground", pathname === l.href && "text-foreground")}>
              {t(l.key)}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <LanguageSwitcher />
          <ThemeSwitcher />
          {account ? <Button asChild variant="ghost" className="hidden sm:inline-flex"><Link href={account.href}>{account.label}</Link></Button> : null}
          <Button asChild className="hidden sm:inline-flex" data-testid="header-book"><Link href="/book-repair">{t("site.bookSlot")}</Link></Button>
          <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("site.nav.menu")} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? <XIcon /> : <MenuIcon />}
          </Button>
        </div>
      </div>
      {open ? (
        <nav className="border-t border-border bg-background px-4 pb-4 md:hidden" aria-label={t("site.nav.label")}>
          {LINKS.map((l) => <Link key={l.href} href={l.href} className="block border-b border-border py-3 text-sm font-medium">{t(l.key)}</Link>)}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button asChild variant="outline"><Link href="/track">{t("site.nav.track")}</Link></Button>
            <Button asChild><Link href="/book-repair">{t("site.bookSlot")}</Link></Button>
          </div>
        </nav>
      ) : null}
    </header>
  );
}

export function SiteFooter({ profile }: { profile: PublicProfile | null }) {
  const { t } = useI18n();
  const p = profile?.configured ? profile : null;
  const wa = p?.whatsappNumber?.replace(/[^\d]/g, "");
  return (
    <footer className="border-t border-border bg-[#0b1220] text-slate-300">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="space-y-4">
          <SiteLogo inverted />
          <p className="max-w-sm text-sm leading-relaxed text-slate-400">{p?.tagline ?? t("site.footer.blurb")}</p>
          {p ? (
            <ul className="space-y-2 text-sm">
              {p.address ? <li className="flex gap-2"><MapPinIcon className="mt-0.5 size-4 shrink-0 text-slate-500" />{p.mapUrl ? <a href={p.mapUrl} target="_blank" rel="noreferrer" className="hover:text-white">{p.address}</a> : p.address}</li> : null}
              {p.phone ? <li className="flex gap-2"><PhoneIcon className="size-4 shrink-0 text-slate-500" /><a href={`tel:${p.phone}`} className="hover:text-white">{p.phone}</a></li> : null}
              {wa ? <li className="flex gap-2"><MessageCircleIcon className="size-4 shrink-0 text-slate-500" /><a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="hover:text-white">WhatsApp</a></li> : null}
              {p.email ? <li className="flex gap-2"><MailIcon className="size-4 shrink-0 text-slate-500" /><a href={`mailto:${p.email}`} className="hover:text-white">{p.email}</a></li> : null}
            </ul>
          ) : null}
        </div>
        <div>
          <p className="text-sm font-semibold text-white">{t("site.footer.explore")}</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            {[...LINKS, { href: "/book-repair", key: "site.bookSlot" as TranslationKey }].map((l) => <li key={l.href}><Link href={l.href} className="hover:text-white">{t(l.key)}</Link></li>)}
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-white">{t("site.footer.account")}</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link href="/login" className="hover:text-white">{t("site.staffLogin")}</Link></li>
            <li><Link href="/privacy" className="hover:text-white">{t("site.nav.privacy")}</Link></li>
            <li><Link href="/terms" className="hover:text-white">{t("site.nav.terms")}</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/5">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-slate-500 sm:px-6">© {new Date().getFullYear()} {p?.businessName ?? t("app.name")}</p>
      </div>
    </footer>
  );
}
