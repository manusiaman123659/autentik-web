"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Link from "@/i18n/navigation";
import {
  Cpu,
  LayoutDashboard,
  Settings,
  Droplets,
  BarChart2,
  Headset,
  ArrowRight,
  ShieldCheck,
  Clock,
  Wrench,
  ChevronDown,
} from "lucide-react";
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

const iconMap: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  Cpu,
  LayoutDashboard,
  Settings,
  Droplets,
  BarChart2,
  Headset,
  Wrench,
};

type HighlightKey = "one" | "two" | "three" | "four";

const serviceDetailsData: {
  id: string;
  index: string;
  category: string;
  icon: string;
  highlightKeys: readonly HighlightKey[];
  hideTarget?: boolean;
}[] = [
  {
    id: "iot-monitoring",
    index: "01",
    category: "iot",
    icon: "Cpu",
    highlightKeys: ["one", "two", "three", "four"],
    hideTarget: true,
  },
  {
    id: "lab-engineering",
    index: "02",
    category: "lab",
    icon: "LayoutDashboard",
    highlightKeys: ["one", "two", "three", "four"],
  },
  {
    id: "calibration",
    index: "03",
    category: "maintenance",
    icon: "Settings",
    highlightKeys: ["one", "two", "three", "four"],
  },
  {
    id: "water-treatment",
    index: "04",
    category: "water",
    icon: "Droplets",
    highlightKeys: ["one", "two", "three", "four"],
  },
  {
    id: "platform-integration",
    index: "05",
    category: "iot",
    icon: "BarChart2",
    highlightKeys: ["one", "two", "three", "four"],
  },
  {
    id: "consulting",
    index: "06",
    category: "lab",
    icon: "Headset",
    highlightKeys: ["one", "two", "three"],
    hideTarget: true,
  },
];

const heroBadges = [
  { key: "standards", icon: ShieldCheck },
  { key: "iot", icon: Cpu },
  { key: "technicians", icon: Wrench },
  { key: "support", icon: Clock },
] as const;

const processSteps = [
  { step: "01" },
  { step: "02" },
  { step: "03" },
  { step: "04" },
  { step: "05" },
];

const faqs = ["system", "warranty", "survey"] as const;
const categories = ["all", "iot", "lab", "maintenance", "water"] as const;

export default function ServicesClient() {
  const t = useTranslations("services.ui");
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const filteredServices =
    activeCategory === "all"
      ? serviceDetailsData
      : serviceDetailsData.filter((s) => s.category === activeCategory);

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
                text={t("hero.heading")}
                highlight={t("hero.highlight")}
                highlightClassName="text-teal-700 dark:text-teal-300"
                underlineHighlight
                immediate
                stagger={0.055}
                className="text-4xl sm:text-5xl font-bold text-heading mb-6 leading-tight"
              />
              <Reveal immediate delay={0.22} y={14}>
                <p className="text-body dark:text-slate-300 text-lg leading-relaxed mb-10 max-w-2xl">
                  {t("hero.description")}
                </p>
              </Reveal>
              <Reveal immediate delay={0.32} y={14}>
                <div className="flex flex-wrap items-center gap-3.5">
                  <Link
                    href="/contact"
                    id="services-consult-btn"
                    className="group btn-primary px-7 py-3.5 rounded-xl"
                  >
                    <span>{t("hero.contact")}</span>
                    <ArrowRight
                      size={18}
                      className="transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </Link>
                  <Link
                    href="#services-list"
                    id="services-[#services-list]-btn"
                    className="group btn-secondary px-7 py-3.5 rounded-xl"
                  >
                    <span>{t("hero.catalogue")}</span>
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
              {heroBadges.map(({ key, icon: BadgeIcon }) => (
                <StaggerItem key={key}>
                  <InteractiveCard className="h-full p-6 rounded-2xl bg-white/75 dark:bg-white/5 border border-base dark:border-white/10 backdrop-blur-md">
                    <BadgeIcon
                      size={30}
                      className="text-[#14B8A6] mb-3 transition-transform duration-300 group-hover:scale-105"
                      aria-hidden="true"
                    />
                    <h4 className="text-heading font-bold text-base mb-1">
                      {t(`badges.${key}.title`)}
                    </h4>
                    <p className="text-sm text-body">{t(`badges.${key}.description`)}</p>
                  </InteractiveCard>
                </StaggerItem>
              ))}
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

          {/* Minimal Underline Filter Tabs */}
          <div className="border-b border-base mb-2 overflow-x-auto overflow-y-hidden scrollbar-thin">
            <div className="flex min-w-max items-center gap-6 sm:gap-8">
              {categories.map((category) => {
                const isActive = activeCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setActiveCategory(category)}
                    className={`relative pb-3.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap border-b-2 -mb-px ${
                      isActive
                        ? "border-[#0EA5A0] text-heading"
                        : "border-transparent text-body hover:text-heading"
                    }`}
                  >
                    {t(`categories.${category}`)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Structured Hairline Rows */}
          <StaggerGroup
            key={activeCategory}
            stagger={0.08}
            className="divide-y border-b"
            style={{ borderColor: "var(--border-color)" }}
          >
            {filteredServices.map((service) => {
              const IconComponent = iconMap[service.icon] || Wrench;
              return (
                <StaggerItem key={service.id}>
                  <InteractiveCard
                    className="rounded-xl border border-transparent px-3 sm:px-5 -mx-3 sm:-mx-5 my-1 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] hover:shadow-none"
                  >
                    <article
                      id={service.id}
                      className="py-9 lg:py-11 grid gap-8 lg:grid-cols-[64px_1fr_1.1fr] lg:items-start"
                    >
                      {/* Column 1: Index + Minimal Line Icon */}
                      <div className="flex items-center gap-3 lg:block">
                        <span className="text-xs font-bold tracking-[0.18em] text-[#0D9E98] dark:text-[#14B8A6] block">
                          {service.index}
                        </span>
                        <IconComponent
                          size={20}
                          className="text-body lg:mt-4 shrink-0 transition-transform duration-300 group-hover:scale-105 group-hover:text-[#0EA5A0]"
                        />
                      </div>

                      {/* Column 2: Service Title, Summary, Target & Quiet Link */}
                      <div className="lg:pr-8">
                        <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-heading">
                          {t(`items.${service.id}.title`)}
                        </h3>
                        <p className="mt-3 text-sm sm:text-base leading-relaxed text-body">
                          {t(`items.${service.id}.description`)}
                        </p>
                        {!service.hideTarget && t(`items.${service.id}.target`) && (
                          <p className="mt-4 text-xs leading-relaxed text-muted-custom">
                            {t(`items.${service.id}.target`)}
                          </p>
                        )}
                        <div className="mt-5">
                          <Link
                            href="/contact"
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D9E98] dark:text-[#2DD4BF] hover:gap-2.5 transition-all"
                          >
                            {t("catalogue.consult")}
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
                          {service.highlightKeys.map((key) => (
                            <StaggerItem key={key} y={8}>
                              <div className="flex items-baseline gap-3 text-sm leading-relaxed">
                                <span
                                  aria-hidden="true"
                                  className="h-1.5 w-1.5 rounded-full bg-[#0EA5A0] shrink-0 translate-y-[-1px]"
                                />
                                <span className="text-heading">
                                  {t(`items.${service.id}.highlights.${key}`)}
                                </span>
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
            {/* Progressive horizontal connector on desktop */}
            <ProgressLine
              orientation="horizontal"
              className="hidden lg:block absolute top-10 left-[8%] right-[8%] h-px bg-gradient-to-r from-teal-500/15 via-teal-500/55 to-teal-500/15 pointer-events-none"
            />
            {/* Progressive vertical connector on mobile */}
            <ProgressLine
              orientation="vertical"
              className="lg:hidden absolute top-6 bottom-6 left-5 w-px bg-gradient-to-b from-teal-500/15 via-teal-500/55 to-teal-500/15 pointer-events-none"
            />

            <StaggerGroup
              stagger={0.09}
              className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-6 relative z-10"
            >
              {processSteps.map((step) => (
                <StaggerItem key={step.step} className="h-full">
                  <InteractiveCard
                    className="h-full p-6 rounded-2xl border flex flex-col justify-between"
                    style={{
                      backgroundColor: "var(--bg-card)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <div>
                      <span className="text-3xl font-extrabold text-[#0EA5A0]/40 transition-colors duration-300 group-hover:text-[#0EA5A0] mb-3 block">
                        {step.step}
                      </span>
                      <h4
                        className="text-base font-bold mb-2 transition-colors duration-200 group-hover:text-[#0EA5A0]"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t(`process.steps.${step.step}.title`)}
                      </h4>
                      <p
                        className="text-sm leading-relaxed"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {t(`process.steps.${step.step}.description`)}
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
            {faqs.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <StaggerItem key={faq}>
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
                      aria-controls={`service-faq-${faq}`}
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      className="w-full p-6 text-left flex items-center justify-between font-bold text-base gap-4 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500/40"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <span>{t(`faq.items.${faq}.question`)}</span>
                      <ChevronDown
                        size={20}
                        className={`shrink-0 transition-transform duration-300 ease-out ${
                          isOpen ? "rotate-180 text-[#0EA5A0]" : "text-slate-400"
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    <SmoothAccordion open={isOpen} id={`service-faq-${faq}`}>
                      <div
                        className="px-6 pb-6 text-sm leading-relaxed border-t pt-4"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {t(`faq.items.${faq}.answer`)}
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
