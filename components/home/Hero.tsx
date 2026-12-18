"use client";

import { useState, useEffect, useCallback } from "react";
import { useTranslations } from "next-intl";
import Link from "@/i18n/navigation";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Factory } from "lucide-react";
import type { HeroSlideResolved } from "@/lib/public-data";

const AUTO_SLIDE_MS = 5000;

function getCircularOffset(index: number, current: number, total: number): number {
  let diff = index - current;
  const half = Math.floor(total / 2);
  if (diff > half) diff -= total;
  if (diff < -half) diff += total;
  return diff;
}

export default function Hero({ slides }: { slides: HeroSlideResolved[] }) {
  const t = useTranslations("home.hero");
  const [currentSlide, setCurrentSlide] = useState(0);
  const [paused, setPaused] = useState(false);

  const total = slides.length;
  const goPrev = useCallback(() => {
    if (total <= 1) return;
    setCurrentSlide((prev) => (prev - 1 + total) % total);
  }, [total]);

  const goNext = useCallback(() => {
    if (total <= 1) return;
    setCurrentSlide((prev) => (prev + 1) % total);
  }, [total]);

  useEffect(() => {
    if (total <= 1 || paused) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % total);
    }, AUTO_SLIDE_MS);
    return () => clearInterval(timer);
  }, [total, paused]);

  if (total === 0) return null;

  const activeSlide = slides[currentSlide] ?? slides[0];

  return (
    <section
      aria-label={t("portfolioLabel")}
      className="relative overflow-hidden border-b border-base pt-20 pb-8 sm:pt-24 sm:pb-10"
      style={{
        background: "linear-gradient(180deg, var(--bg-secondary) 0%, var(--bg-primary) 100%)",
      }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <h1 className="sr-only">PT Autentik Karya Analitika — {activeSlide.productName}</h1>

      {/* Subtle brand-accent glow behind active card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 mx-auto h-80 w-[520px] rounded-full opacity-15 blur-3xl transition-colors duration-700"
        style={{
          background: `radial-gradient(circle, ${activeSlide.accentColor || "#0EA5A0"}, transparent 70%)`,
        }}
      />

      <div className="container-custom relative z-10">
        {/* Stacked Coverflow Stage (Portrait Cards + Smooth 3D Motion) */}
        <div
          className="relative mx-auto flex h-[430px] sm:h-[480px] lg:h-[500px] max-w-5xl items-center justify-center"
          style={{ perspective: "1200px" }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") goPrev();
            if (e.key === "ArrowRight") goNext();
          }}
        >
          {/* Left Arrow */}
          {total > 1 && (
            <button
              type="button"
              onClick={goPrev}
              aria-label={t("previous")}
              className="absolute left-0 sm:left-2 z-40 flex h-11 w-11 items-center justify-center rounded-full border shadow-md backdrop-blur-md transition-all duration-300 hover:scale-105 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0]"
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              <ChevronLeft size={20} />
            </button>
          )}

          {/* Stacked Portrait Cards */}
          {slides.map((slide, index) => {
            const offset = getCircularOffset(index, currentSlide, total);
            const absOffset = Math.abs(offset);
            const isVisible = absOffset <= 2;
            const isCenter = offset === 0;
            const targetHref = slide.ctaLink || "/products";
            const buttonLabel = slide.ctaLabel || t("viewProduct");

            const translateX =
              offset === 0
                ? "0%"
                : offset === -1
                  ? "-58%"
                  : offset === 1
                    ? "58%"
                    : offset < -1
                      ? "-106%"
                      : "106%";
            const rotateY =
              offset === 0 ? "0deg" : offset < 0 ? "12deg" : "-12deg";
            const scale = isCenter ? 1 : absOffset === 1 ? 0.86 : 0.74;
            const zIndex = isCenter ? 30 : absOffset === 1 ? 20 : 10;
            const opacity = !isVisible ? 0 : isCenter ? 1 : absOffset === 1 ? 0.88 : 0.6;

            return (
              <div
                key={slide.key}
                onClick={() => {
                  if (!isCenter) setCurrentSlide(index);
                }}
                style={{
                  transform: `translateX(${translateX}) scale(${scale}) rotateY(${rotateY})`,
                  zIndex,
                  opacity,
                  transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                }}
                className={`absolute w-[250px] sm:w-[280px] lg:w-[300px] h-[380px] sm:h-[420px] lg:h-[440px] transition-all duration-700 ${!isVisible ? "pointer-events-none" : isCenter ? "" : "cursor-pointer"
                  } ${absOffset === 2 ? "hidden md:block" : ""}`}
              >
                <div
                  className={`flex h-full w-full flex-col overflow-hidden rounded-2xl border transition-shadow duration-300 ${
                    isCenter
                      ? "border-[#0EA5A0] dark:border-teal-500/40 shadow-2xl dark:shadow-black/50"
                      : "border-slate-200 dark:border-white/10 shadow-xl dark:shadow-black/40"
                  }`}
                  style={{
                    backgroundColor: "var(--bg-card)",
                  }}
                >
                  {/* Dominant Portrait Product Visual (~73% height) */}
                  <div
                    className="relative w-full flex-1 overflow-hidden bg-white dark:bg-slate-800"
                    style={{ minHeight: "265px" }}
                  >
                    {/* Subtle radial spotlight in Dark Mode so dark devices stand out cleanly */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 hidden dark:block"
                      style={{
                        background:
                          "radial-gradient(circle at 50% 46%, rgba(255,255,255,0.15) 0%, rgba(14,165,160,0.07) 48%, transparent 78%)",
                      }}
                    />
                    {slide.productImage ? (
                      <Image
                        src={slide.productImage}
                        alt={slide.productName}
                        fill
                        sizes="(max-width: 640px) 250px, 300px"
                        className={`relative z-10 object-contain p-5 transition-transform duration-700 ${
                          isCenter ? "scale-100" : "scale-95"
                        }`}
                        loading={isCenter ? "eager" : "lazy"}
                      />
                    ) : (
                      <div className="relative z-10 flex h-full w-full items-center justify-center">
                        <Factory size={72} strokeWidth={1.25} className="text-[#0EA5A0]" aria-hidden="true" />
                      </div>
                    )}
                    {!isCenter && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 z-20 bg-[#0B1F3A]/20 dark:bg-[#050D1A]/45 transition-opacity duration-500"
                      />
                    )}
                  </div>

                  {/* Compact Footer (~27% height): Product Name + CTA */}
                  <div
                    className="shrink-0 px-4 py-4 text-center"
                    style={{
                      background: "linear-gradient(180deg, #0B1F3A 0%, #0E2A4D 100%)",
                    }}
                  >
                    <h2 className="text-base sm:text-lg font-bold text-white leading-snug line-clamp-1">
                      {slide.productName}
                    </h2>
                    <div className="mt-2.5 flex justify-center">
                      <Link
                        href={targetHref}
                        tabIndex={isCenter ? 0 : -1}
                        onClick={(e) => {
                          if (!isCenter) {
                            e.preventDefault();
                            setCurrentSlide(index);
                          }
                        }}
                        className="inline-flex items-center justify-center rounded-full px-4 py-1.5 text-xs font-semibold text-white transition-all duration-300 hover:opacity-90 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14B8A6]"
                        style={{ backgroundColor: "#0EA5A0" }}
                      >
                        {buttonLabel}
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Right Arrow */}
          {total > 1 && (
            <button
              type="button"
              onClick={goNext}
              aria-label={t("next")}
              className="absolute right-0 sm:right-2 z-40 flex h-11 w-11 items-center justify-center rounded-full border shadow-md backdrop-blur-md transition-all duration-300 hover:scale-105 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0]"
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              <ChevronRight size={20} />
            </button>
          )}
        </div>

        {/* Slide Indicators with 5s Auto-Slide Progress Bar */}
        {total > 1 && (
          <div className="mt-3 flex justify-center gap-2">
            {slides.map((slide, index) => {
              const isActive = index === currentSlide;
              return (
                <button
                  key={slide.key}
                  type="button"
                  onClick={() => setCurrentSlide(index)}
                  className="relative h-2 overflow-hidden rounded-full bg-slate-300 dark:bg-slate-700 transition-all duration-300 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0]"
                  style={{
                    width: isActive ? "36px" : "8px",
                  }}
                  aria-label={t("slide", { number: index + 1 })}
                  aria-current={isActive ? "true" : undefined}
                >
                  {isActive && (
                    <span
                      key={`${currentSlide}-${paused ? "paused" : "run"}`}
                      className="block h-full rounded-full"
                      style={{
                        backgroundColor: "#0EA5A0",
                        width: paused ? "100%" : undefined,
                        animation: paused
                          ? "none"
                          : `hero-slide-progress ${AUTO_SLIDE_MS}ms linear forwards`,
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <style jsx>{`
        @keyframes hero-slide-progress {
          from {
            width: 0%;
          }
          to {
            width: 100%;
          }
        }
      `}</style>
    </section>
  );
}
