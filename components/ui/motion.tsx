"use client";

import { useCallback, useRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import { cn } from "@/lib/utils";

export const MOTION_EASE = [0.22, 1, 0.36, 1] as const;

interface TextRevealProps {
  text: string;
  highlight?: string;
  highlightClassName?: string;
  underlineHighlight?: boolean;
  as?: "h1" | "h2" | "h3" | "p" | "span";
  className?: string;
  style?: CSSProperties;
  delay?: number;
  stagger?: number;
  immediate?: boolean;
}

/**
 * Kinetic masked word-by-word reveal (translateY(100%) -> 0 + opacity).
 * Text stays fully rendered in SSR HTML for SEO; honors prefers-reduced-motion.
 */
export function TextReveal({
  text,
  highlight,
  highlightClassName = "text-teal-700 dark:text-teal-300",
  underlineHighlight = false,
  as = "h1",
  className,
  style,
  delay = 0,
  stagger = 0.055,
  immediate = true,
}: TextRevealProps) {
  const prefersReduced = useReducedMotion();
  const Tag = as;

  const baseWords = text.trim().split(/\s+/).filter(Boolean);
  const highlightWords = highlight ? highlight.trim().split(/\s+/).filter(Boolean) : [];
  const allTokens = [
    ...baseWords.map((word) => ({ word, isHighlight: false })),
    ...highlightWords.map((word) => ({ word, isHighlight: true })),
  ];

  if (prefersReduced) {
    return (
      <Tag className={className} style={style}>
        {text}
        {highlight ? (
          <>
            {" "}
            <span className={highlightClassName}>{highlight}</span>
          </>
        ) : null}
      </Tag>
    );
  }

  return (
    <Tag className={className} style={style}>
      {allTokens.map((token, idx) => {
        const isLast = idx === allTokens.length - 1;
        const wordDelay = delay + idx * stagger;
        const isLastHighlight =
          underlineHighlight && token.isHighlight && idx === allTokens.length - 1;

        return (
          <span
            key={`${token.word}-${idx}`}
            className="inline-block overflow-hidden align-bottom py-[0.06em] -my-[0.06em]"
          >
            <motion.span
              className={cn(
                "inline-block will-change-transform",
                token.isHighlight && highlightClassName,
                isLastHighlight && "relative",
              )}
              initial={{ y: "100%", opacity: 0 }}
              {...(immediate
                ? { animate: { y: "0%", opacity: 1 } }
                : {
                    whileInView: { y: "0%", opacity: 1 },
                    viewport: { once: true, amount: 0.2 },
                  })}
              transition={{
                duration: 0.56,
                delay: wordDelay,
                ease: MOTION_EASE,
              }}
            >
              {token.word}
              {isLastHighlight && (
                <motion.span
                  aria-hidden="true"
                  className="absolute left-0 right-0 -bottom-1 h-[3px] rounded-full bg-teal-500/70 dark:bg-teal-400/70 origin-left"
                  initial={{ scaleX: 0 }}
                  {...(immediate
                    ? { animate: { scaleX: 1 } }
                    : {
                        whileInView: { scaleX: 1 },
                        viewport: { once: true, amount: 0.2 },
                      })}
                  transition={{
                    duration: 0.55,
                    delay: wordDelay + 0.18,
                    ease: MOTION_EASE,
                  }}
                />
              )}
            </motion.span>
            {!isLast && "\u00A0"}
          </span>
        );
      })}
    </Tag>
  );
}

interface RevealProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  delay?: number;
  y?: number;
  duration?: number;
  immediate?: boolean;
}

export function Reveal({
  children,
  className,
  style,
  delay = 0,
  y = 18,
  duration = 0.52,
  immediate = false,
}: RevealProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={className}
      style={style}
      initial={{ opacity: 0, y }}
      {...(immediate
        ? { animate: { opacity: 1, y: 0 } }
        : {
            whileInView: { opacity: 1, y: 0 },
            viewport: { once: true, amount: 0.15 },
          })}
      transition={{ duration, delay, ease: MOTION_EASE }}
    >
      {children}
    </motion.div>
  );
}

interface ScaleInProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  immediate?: boolean;
}

export function ScaleIn({
  children,
  className,
  delay = 0,
  immediate = true,
}: ScaleInProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, scale: 0.9 }}
      {...(immediate
        ? { animate: { opacity: 1, scale: 1 } }
        : {
            whileInView: { opacity: 1, scale: 1 },
            viewport: { once: true, amount: 0.2 },
          })}
      transition={{ duration: 0.55, delay, ease: MOTION_EASE }}
    >
      {children}
    </motion.div>
  );
}

interface StaggerGroupProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  stagger?: number;
  delayChildren?: number;
  immediate?: boolean;
}

export function StaggerGroup({
  children,
  className,
  style,
  stagger = 0.08,
  delayChildren = 0,
  immediate = false,
}: StaggerGroupProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  const variants: Variants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: stagger,
        delayChildren,
      },
    },
  };

  return (
    <motion.div
      className={className}
      style={style}
      variants={variants}
      initial="hidden"
      {...(immediate
        ? { animate: "visible" }
        : {
            whileInView: "visible",
            viewport: { once: true, amount: 0.12 },
          })}
    >
      {children}
    </motion.div>
  );
}

interface StaggerItemProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  y?: number;
}

export function StaggerItem({
  children,
  className,
  style,
  y = 16,
}: StaggerItemProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  const variants: Variants = {
    hidden: { opacity: 0, y },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.48, ease: MOTION_EASE },
    },
  };

  return (
    <motion.div className={className} style={style} variants={variants}>
      {children}
    </motion.div>
  );
}

interface InteractiveCardProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  spotlight?: boolean;
}

/**
 * Subtle elevation + soft border transition + fine-pointer-only radial spotlight.
 * Uses CSS custom properties directly on DOM ref (zero React re-renders on mousemove).
 */
export function InteractiveCard({
  children,
  className,
  style,
  spotlight = true,
}: InteractiveCardProps) {
  const prefersReduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handleMouseMove = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (!spotlight || prefersReduced || !cardRef.current) return;
      const rect = cardRef.current.getBoundingClientRect();
      cardRef.current.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      cardRef.current.style.setProperty("--my", `${e.clientY - rect.top}px`);
    },
    [spotlight, prefersReduced],
  );

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      className={cn(
        "group relative overflow-hidden transition-[transform,border-color,box-shadow] duration-300 ease-out hover:-translate-y-1 hover:border-teal-500/35 dark:hover:border-teal-400/35 hover:shadow-md",
        className,
      )}
      style={style}
    >
      {spotlight && !prefersReduced && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100"
          style={{
            background:
              "radial-gradient(280px circle at var(--mx, 50%) var(--my, 50%), rgba(14, 165, 160, 0.09), transparent 70%)",
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

interface SmoothAccordionProps {
  open: boolean;
  id?: string;
  children: ReactNode;
  className?: string;
}

/**
 * Silky CSS grid-template-rows 0fr -> 1fr accordion (no abrupt height jump).
 */
export function SmoothAccordion({
  open,
  id,
  children,
  className,
}: SmoothAccordionProps) {
  return (
    <div
      id={id}
      aria-hidden={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className={cn("overflow-hidden", className)}>{children}</div>
    </div>
  );
}

interface ProgressLineProps {
  orientation: "horizontal" | "vertical";
  className?: string;
}

/**
 * Scroll-triggered progressive connector line for multi-step workflows.
 */
export function ProgressLine({ orientation, className }: ProgressLineProps) {
  const prefersReduced = useReducedMotion();
  const isHorizontal = orientation === "horizontal";

  if (prefersReduced) {
    return <div aria-hidden="true" className={className} />;
  }

  return (
    <motion.div
      aria-hidden="true"
      className={cn(isHorizontal ? "origin-left" : "origin-top", className)}
      initial={isHorizontal ? { scaleX: 0 } : { scaleY: 0 }}
      whileInView={isHorizontal ? { scaleX: 1 } : { scaleY: 1 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.85, delay: 0.12, ease: MOTION_EASE }}
    />
  );
}
