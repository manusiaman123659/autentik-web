import Link from "@/i18n/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import Image from "next/image";
import { Mail } from "lucide-react";
import { getPublicContactSettings } from "@/lib/public-data";
import { getPublicFooterServices } from "@/lib/services-data";
import { pickLocalizedText } from "@/lib/data/services-cms";
import { isPublicLocale } from "@/i18n/locales";

const MAX_FOOTER_SERVICES = 6;
const FOOTER_LINK_CLASS =
  "text-slate-400 text-sm hover:text-[#14B8A6] transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/70";
const FOOTER_ICON_CLASS =
  "w-9 h-9 rounded-md bg-white/10 hover:bg-[#0EA5A0] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/70";

const socialIconProps = {
  xmlns: "http://www.w3.org/2000/svg",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function InstagramIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} {...socialIconProps}>
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function LinkedinIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} {...socialIconProps}>
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
      <rect width="4" height="12" x="2" y="9" />
      <circle cx="4" cy="4" r="2" />
    </svg>
  );
}

function YoutubeIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} {...socialIconProps}>
      <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
      <path d="m10 15 5-3-5-3z" />
    </svg>
  );
}

function FacebookIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} {...socialIconProps}>
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

const socialIcons = {
  instagram: InstagramIcon,
  linkedin: LinkedinIcon,
  facebook: FacebookIcon,
  youtube: YoutubeIcon,
};

const quickLinks = [
  { label: "footerPrivacy", href: "/privacy-policy" },
  { label: "footerTerms", href: "/terms-of-service" },
  { label: "footerAbout", href: "/about" },
  { label: "footerResearch", href: "/research-partnership" },
  { label: "distributors", href: "/distributors" },
  { label: "footerCareers", href: "/careers" },
  { label: "footerContact", href: "/contact" },
] as const;

export default async function Footer() {
  const [currentLocale, t, company, common, { office, socials }, activeServices] =
    await Promise.all([
      getLocale(),
      getTranslations("navigation"),
      getTranslations("company.footer"),
      getTranslations("common"),
      getPublicContactSettings("id"),
      getPublicFooterServices(),
    ]);
  const locale = isPublicLocale(currentLocale) ? currentLocale : "id";
  const visibleServices = activeServices.slice(0, MAX_FOOTER_SERVICES);
  const hasMoreServices = activeServices.length > MAX_FOOTER_SERVICES;

  return (
    <footer style={{ backgroundColor: "#0B1F3A" }} className="text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Column 1: Brand */}
          <div className="space-y-4">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 sm:gap-3 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/70"
            >
              <Image
                src="/images/logo_aka/logo-autentik-transparent.png"
                alt={common("logo")}
                width={40}
                height={40}
                className="h-10 w-10 shrink-0 object-contain drop-shadow-[0_0_4px_rgba(255,255,255,0.16)]"
              />
              <h3 className="text-xl sm:text-[22px] font-bold text-white tracking-tight leading-none">Autentik</h3>
            </Link>
            <p className="text-slate-300 text-sm leading-relaxed">
              PT Autentik Karya Analitika. {company("description")} Smart Technology is Yours.
            </p>
            <p className="text-slate-400 text-sm">{company("location")}</p>
          </div>

          {/* Column 2: Quick Links */}
          <div className="space-y-4">
            <h4 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              {t("quickLinks")}
            </h4>
            <ul className="space-y-2.5">
              {quickLinks.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className={FOOTER_LINK_CLASS}>
                    {t(link.label)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Services (Dinamis dari public.services Supabase) */}
          <div className="space-y-4">
            <h4 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              {t("footerServices")}
            </h4>
            <ul className="space-y-2.5">
              {visibleServices.length > 0 ? (
                <>
                  {visibleServices.map((service) => {
                    const anchor = service.slug || service.id;
                    const label = pickLocalizedText(service.title, locale);
                    return (
                      <li key={service.id}>
                        <Link
                          href={`/services#${anchor}`}
                          className={FOOTER_LINK_CLASS}
                        >
                          {label}
                        </Link>
                      </li>
                    );
                  })}
                  {hasMoreServices && (
                    <li className="pt-1">
                      <Link
                        href="/services"
                        className="text-teal-400 text-sm font-medium hover:text-teal-300 transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/70"
                      >
                        {t("viewAllServices")}
                      </Link>
                    </li>
                  )}
                </>
              ) : (
                <li>
                  <Link href="/services" className={FOOTER_LINK_CLASS}>
                    {t("viewAllServices")}
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Column 4: Connect */}
          <div className="space-y-4">
            <h4 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              {t("connect")}
            </h4>
            <div className="flex items-center gap-3">
              {socials.map((social) => {
                const Icon = socialIcons[social.platform];
                return (
                  <a
                    key={social.platform}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.label}
                    className={FOOTER_ICON_CLASS}
                  >
                    <Icon size={16} />
                  </a>
                );
              })}
              {office?.email && (
                <a
                  href={`mailto:${office.email}`}
                  aria-label={company("email")}
                  className={FOOTER_ICON_CLASS}
                >
                  <Mail size={16} />
                </a>
              )}
            </div>
            {office?.email && <p className="text-slate-400 text-sm">{office.email}</p>}
          </div>
        </div>

        {/* Bottom bar */}
        <div className="mt-12 pt-6 border-t border-white/10 text-center">
          <p className="text-slate-400 text-sm">
            © 2026 PT Autentik Karya Analitika. {company("rights")}
          </p>
        </div>
      </div>
    </footer>
  );
}
