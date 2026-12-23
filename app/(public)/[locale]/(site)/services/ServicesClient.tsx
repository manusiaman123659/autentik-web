"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Link from "@/i18n/navigation";
import { ArrowRight, ChevronDown, Headset, Wrench } from "lucide-react";
import SectionHeading from "@/components/ui/SectionHeading";
import {
  InteractiveCard,
  ProgressLine,
  Reveal,
  SmoothAccordion,
  StaggerGroup,
  StaggerItem,
  TextReveal,
} from "@/components/ui/motion";
import { SERVICE_ICON_MAP } from "@/components/services/serviceIcons";
import {
  pickLocalizedList,
  pickLocalizedText,
  type ServicesCmsBundle,
} from "@/lib/data/services-cms";
import type { PublicLocale } from "@/i18n/locales";

function splitHeroTitle(fullTitle: string): { heading: string; highlight?: string } {
  const trimmed = fullTitle.trim();
  if (trimmed.toLowerCase().endsWith("is yours") && trimmed.length > 8) {
    return {
      heading: trimmed.slice(0, trimmed.length - 8).trim(),
      highlight: trimmed.slice(trimmed.length - 8).trim(),
    };
  }
  return { heading: trimmed };
}

export default function ServicesClient({
  cms,
  locale,
}: {
  cms: ServicesCmsBundle;
  locale: PublicLocale;
}) {
  const t = useTranslations("services.ui");
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const rawHeroTitle = pickLocalizedText(cms.settings.hero_title, locale, "Smart Technology is Yours");
  const { heading: heroHeading, highlight: heroHighlight } = splitHeroTitle(rawHeroTitle);
  const heroDescription = pickLocalizedText(cms.settings.hero_description, locale, t("hero.description"));
  const primaryCtaLabel = pickLocalizedText(cms.settings.primary_cta_label, locale, t("hero.contact"));
  const secondaryCtaLabel = pickLocalizedText(cms.settings.secondary_cta_label, locale, t("hero.catalogue"));

  const workflowColsClass =
    cms.workflows.length === 4
      ? "lg:grid-cols-4"
      : cms.workflows.length === 3
        ? "lg:grid-cols-3"
        : "lg:grid-cols-5";

  return (
    <div className="overflow-x-clip">
      {/* Hero Section */}
      <section className="py-24 relative overflow-hidden public-page-hero">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.06] dark:opacity-[0.07] pointer-events-none"
          style={{
            backgroundImage: "radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)",
            backgroundSize: "32px 32px",
          }}
        />
        <div
          aria-hidden="true"
          className="absolute top-10 right-10 w-96 h-96 rounded-full opacity-15 blur-3xl pointer-events-none"
          style={{
            background: "radial-gradient(circle, #0EA5A0, transparent)",
          }}
        />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7">
              <TextReveal
                as="h1"
                text={heroHeading}
                highlight={heroHighlight}
                highlightClassName="text-teal-700 dark:text-teal-300"
                underlineHighlight={Boolean(heroHighlight)}
                immediate
                stagger={0.055}
                className="text-4xl sm:text-5xl font-bold text-heading mb-6 leading-tight"
              />
              <Reveal immediate delay={0.22} y={14}>
                <p className="text-body dark:text-slate-300 text-lg leading-relaxed mb-10 max-w-2xl">
                  {heroDescription}
                </p>
              </Reveal>
              <Reveal immediate delay={0.32} y={14}>
                <div className="flex flex-wrap items-center gap-3.5">
                  <Link
                    href="/contact"
                    id="services-consult-btn"
                    className="group btn-primary px-7 py-3.5 rounded-xl"
                  >
                    <span>{primaryCtaLabel}</span>
                    <ArrowRight
                      size={18}
                      className="transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </Link>
                  <Link
                    href="#services-list"
                    id="services-catalogue-btn"
                    className="group btn-secondary px-7 py-3.5 rounded-xl"
                  >
                    <span>{secondaryCtaLabel}</span>
                    <ArrowRight
                      size={16}
                      className="transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              </Reveal>
            </div>

            {/* Right Badge Grid — staggered cascade + InteractiveCard */}
            <StaggerGroup
              immediate
              delayChildren={0.18}
              stagger={0.08}
              className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              {cms.highlights.map((item) => {
                const BadgeIcon = SERVICE_ICON_MAP[item.icon] ?? Wrench;
                return (
                  <StaggerItem key={item.id}>
                    <InteractiveCard className="h-full p-6 rounded-2xl bg-white/75 dark:bg-white/5 border border-base dark:border-white/10 backdrop-blur-md">
                      <BadgeIcon
                        size={30}
                        className="text-[#14B8A6] mb-3 transition-transform duration-300 group-hover:scale-105"
                        aria-hidden="true"
                      />
                      <h4 className="text-heading font-bold text-base mb-1">
                        {pickLocalizedText(item.title, locale)}
                      </h4>
                      <p className="text-sm text-body">
                        {pickLocalizedText(item.description, locale)}
                      </p>
                    </InteractiveCard>
                  </StaggerItem>
                );
              })}
            </StaggerGroup>
          </div>
        </div>
      </section>

      {/* Main Services List (Hairline Editorial Index + Interactive Hover) */}
      <section
        id="services-list"
        className="py-20 lg:py-24 border-b border-base"
        style={{ backgroundColor: "var(--bg-primary)" }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <Reveal className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end mb-12">
            <div>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-heading">
                {t("catalogue.title")}
              </h2>
            </div>
            <div>
              <p className="text-base text-body leading-relaxed">
                {t("catalogue.description")}
              </p>
            </div>
          </Reveal>

          {/* Structured Hairline Rows */}
          <StaggerGroup
            stagger={0.08}
            className="divide-y border-t border-b"
            style={{ borderColor: "var(--border-color)" }}
          >
            {cms.services.map((service, index) => {
              const IconComponent = SERVICE_ICON_MAP[service.icon] || Wrench;
              const title = pickLocalizedText(service.title, locale);
              const description = pickLocalizedText(service.description, locale);
              const features = pickLocalizedList(service.features, locale);
              const ctaText = pickLocalizedText(service.cta_label, locale, t("catalogue.consult"));
              const numLabel = String(index + 1).padStart(2, "0");

              return (
                <StaggerItem key={service.id} className="py-2">
                  <InteractiveCard className="rounded-xl border border-transparent hover:bg-slate-50/70 dark:hover:bg-white/[0.02] hover:shadow-none">
                    <article
                      id={service.slug || service.id}
                      className="scroll-mt-24 rounded-xl px-4 sm:px-6 py-8 lg:py-10 grid gap-8 lg:grid-cols-[64px_1fr_1.1fr] lg:items-start transition-colors target:bg-teal-500/[0.06] target:ring-1 target:ring-teal-500/35 dark:target:bg-teal-400/[0.06] dark:target:ring-teal-400/35"
                    >
                      {/* Column 1: Index + Minimal Line Icon */}
                      <div className="flex items-center gap-3 lg:block">
                        <span className="text-xs font-bold tracking-[0.18em] text-[#0D9E98] dark:text-[#14B8A6] block">
                          {numLabel}
                        </span>
                        <IconComponent
                          size={20}
                          className="text-body lg:mt-4 shrink-0 transition-transform duration-300 group-hover:scale-105 group-hover:text-[#0EA5A0]"
                        />
                      </div>

                      {/* Column 2: Service Title, Summary, Optional Image & Quiet Link */}
                      <div className="lg:pr-8">
                        <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-heading">
                          {title}
                        </h3>
                        <p className="mt-3 text-sm sm:text-base leading-relaxed text-body">
                          {description}
                        </p>
                        {service.image_url && (
                          <div className="mt-4 overflow-hidden rounded-xl border border-base bg-slate-50/70 dark:bg-slate-900/50 max-w-sm">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={service.image_url}
                              alt={title}
                              className="h-40 w-full object-contain p-2"
                            />
                          </div>
                        )}
                        <div className="mt-5">
                          <Link
                            href="/contact"
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D9E98] dark:text-[#2DD4BF] hover:gap-2.5 transition-all"
                          >
                            {ctaText}
                            <ArrowRight size={15} />
                          </Link>
                        </div>
                      </div>

                      {/* Column 3: Capabilities — staggered bullet reveal */}
                      <div
                        className="lg:pl-8 lg:border-l"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-custom mb-3.5">
                          {t("catalogue.features")}
                        </p>
                        <StaggerGroup stagger={0.055} className="space-y-2.5">
                          {features.map((feat, fIdx) => (
                            <StaggerItem key={`${service.id}-feat-${fIdx}`} y={8}>
                              <div className="flex items-baseline gap-3 text-sm leading-relaxed">
                                <span
                                  aria-hidden="true"
                                  className="h-1.5 w-1.5 rounded-full bg-[#0EA5A0] shrink-0 translate-y-[-1px]"
                                />
                                <span className="text-heading">{feat}</span>
                              </div>
                            </StaggerItem>
                          ))}
                        </StaggerGroup>
                      </div>
                    </article>
                  </InteractiveCard>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </div>
      </section>

      {/* Service Process Workflow (Progressive Connector Line + Interactive Step Cards) */}
      <section className="py-20" style={{ backgroundColor: "var(--bg-primary)" }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <Reveal>
            <SectionHeading
              title={t("process.title")}
              subtitle={t("process.description")}
              align="center"
            />
          </Reveal>

          <div className="relative mt-12">
            <ProgressLine
              orientation="horizontal"
              className="hidden lg:block absolute top-10 left-[8%] right-[8%] h-px bg-gradient-to-r from-teal-500/15 via-teal-500/55 to-teal-500/15 pointer-events-none"
            />
            <ProgressLine
              orientation="vertical"
              className="lg:hidden absolute top-6 bottom-6 left-5 w-px bg-gradient-to-b from-teal-500/15 via-teal-500/55 to-teal-500/15 pointer-events-none"
            />

            <StaggerGroup
              stagger={0.09}
              className={`grid grid-cols-1 md:grid-cols-3 ${workflowColsClass} gap-6 relative z-10`}
            >
              {cms.workflows.map((step, idx) => (
                <StaggerItem key={step.id} className="h-full">
                  <InteractiveCard
                    className="h-full p-6 rounded-2xl border flex flex-col justify-between"
                    style={{
                      backgroundColor: "var(--bg-card)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <div>
                      <span className="text-3xl font-extrabold text-[#0EA5A0]/40 transition-colors duration-300 group-hover:text-[#0EA5A0] mb-3 block">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <h4
                        className="text-base font-bold mb-2 transition-colors duration-200 group-hover:text-[#0EA5A0]"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {pickLocalizedText(step.title, locale)}
                      </h4>
                      <p
                        className="text-sm leading-relaxed"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {pickLocalizedText(step.description, locale)}
                      </p>
                    </div>
                  </InteractiveCard>
                </StaggerItem>
              ))}
            </StaggerGroup>
          </div>
        </div>
      </section>

      {/* FAQ Section (Staggered + SmoothAccordion) */}
      <section className="py-20" style={{ backgroundColor: "var(--bg-secondary)" }}>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <Reveal>
            <SectionHeading
              title={t("faq.title")}
              subtitle={t("faq.description")}
              align="center"
            />
          </Reveal>

          <StaggerGroup stagger={0.07} className="space-y-4 mt-10">
            {cms.faqs.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <StaggerItem key={faq.id}>
                  <div
                    className={`rounded-2xl border overflow-hidden transition-colors duration-200 ${
                      isOpen
                        ? "border-teal-500/40 dark:border-teal-400/35"
                        : "hover:border-teal-500/25"
                    }`}
                    style={{
                      backgroundColor: "var(--bg-card)",
                      borderColor: isOpen ? undefined : "var(--border-subtle)",
                    }}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`service-faq-${faq.id}`}
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      className="w-full p-6 text-left flex items-center justify-between font-bold text-base gap-4 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500/40"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <span>{pickLocalizedText(faq.question, locale)}</span>
                      <ChevronDown
                        size={20}
                        className={`shrink-0 transition-transform duration-300 ease-out ${
                          isOpen ? "rotate-180 text-[#0EA5A0]" : "text-slate-400"
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    <SmoothAccordion open={isOpen} id={`service-faq-${faq.id}`}>
                      <div
                        className="px-6 pb-6 text-sm leading-relaxed border-t pt-4"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {pickLocalizedText(faq.answer, locale)}
                      </div>
                    </SmoothAccordion>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </div>
      </section>

      {/* Call to Action Banner */}
      <section
        className="py-20 relative overflow-hidden"
        style={{
          background:
            "linear-gradient(135deg, #050d1a 0%, #0B1F3A 50%, #0e2a4d 100%)",
        }}
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
          <Reveal>
            <div className="w-16 h-16 rounded-2xl bg-[#0EA5A0]/20 border border-[#0EA5A0]/40 flex items-center justify-center mx-auto mb-6">
              <Headset size={32} className="text-[#14B8A6]" />
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold text-white mb-4">
              {t("cta.title")}
            </h2>
            <p className="text-slate-300 text-lg mb-8 max-w-2xl mx-auto">
              {t("cta.description")}
            </p>
            <div className="flex flex-wrap gap-4 justify-center">
              <Link
                href="/contact"
                className="group btn-primary px-8 py-4 rounded-xl font-bold"
              >
                <span>{t("cta.contact")}</span>
                <ArrowRight
                  size={18}
                  className="transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Link>
              <Link
                href="/products"
                className="group btn-secondary-dark px-8 py-4 rounded-xl font-bold"
              >
                <span>{t("cta.products")}</span>
                <ArrowRight
                  size={16}
                  className="transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
