"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "@/components/ThemeProvider";

interface GridDot {
  ox: number;
  oy: number;
  x: number;
  y: number;
  t: number;
}

interface CursorParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  alphaScale: number;
}

const LIGHT_RGB: [number, number, number] = [29, 78, 216]; // #1D4ED8 (Biru tegas di atas putih)
const DARK_RGB: [number, number, number] = [255, 255, 255]; // #FFFFFF (Putih)

const SPACING = 30;
const BASE_DOT_RADIUS = 1.5;
const ACTIVE_DOT_BOOST = 1.2;
const LIGHT_IDLE_ALPHA = 0.42;
const DARK_IDLE_ALPHA = 0.34;
const ACTIVE_ALPHA = 0.95;
const INFLUENCE_RADIUS = 120;
const MAX_DISPLACEMENT = 10;
const LERP_FACTOR = 0.14;
const MAX_CURSOR_PARTICLES = 28;

export default function InteractiveDotGrid({
  containerRef,
}: {
  containerRef: React.RefObject<HTMLElement | null>;
}) {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef(theme);
  const redrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    themeRef.current = theme;
    redrawRef.current?.();
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const isStaticMode = () => reducedMotionQuery.matches;

    const isDarkTheme = () => document.documentElement.classList.contains("dark");

    let dots: GridDot[] = [];
    let cursorParticles: CursorParticle[] = [];
    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId: number | null = null;
    let inViewport = true;
    let pointerX = -9999;
    let pointerY = -9999;
    let pointerActive = false;
    let lastSpawnTime = 0;

    const buildGrid = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const cols = Math.ceil(width / SPACING) + 1;
      const rows = Math.ceil(height / SPACING) + 1;
      const offsetX = (width - (cols - 1) * SPACING) / 2;
      const offsetY = (height - (rows - 1) * SPACING) / 2;

      const nextDots: GridDot[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const ox = offsetX + c * SPACING;
          const oy = offsetY + r * SPACING;
          nextDots.push({ ox, oy, x: ox, y: oy, t: 0 });
        }
      }
      dots = nextDots;
    };

    const drawStatic = () => {
      const dark = isDarkTheme();
      const rgb = dark ? DARK_RGB : LIGHT_RGB;
      const idleAlpha = dark ? DARK_IDLE_ALPHA : LIGHT_IDLE_ALPHA;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${idleAlpha})`;

      ctx.beginPath();
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        d.x = d.ox;
        d.y = d.oy;
        d.t = 0;
        ctx.moveTo(d.ox + BASE_DOT_RADIUS, d.oy);
        ctx.arc(d.ox, d.oy, BASE_DOT_RADIUS, 0, Math.PI * 2);
      }
      ctx.fill();
    };

    const spawnCursorCluster = (cx: number, cy: number, now: number) => {
      if (now - lastSpawnTime < 28) return;
      lastSpawnTime = now;

      for (let i = 0; i < 2; i++) {
        if (cursorParticles.length >= MAX_CURSOR_PARTICLES) {
          cursorParticles.shift();
        }
        const angle = Math.random() * Math.PI * 2;
        const spread = 8 + Math.random() * 42;
        const speed = 0.25 + Math.random() * 0.55;
        cursorParticles.push({
          x: cx + Math.cos(angle) * spread,
          y: cy + Math.sin(angle) * spread,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 1.3 + Math.random() * 2.0,
          life: 0,
          maxLife: 40 + Math.random() * 32,
          alphaScale: 0.55 + Math.random() * 0.35,
        });
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = () => {
      rafId = null;
      if (!inViewport) return;

      if (isStaticMode()) {
        drawStatic();
        return;
      }

      const dark = isDarkTheme();
      const rgb = dark ? DARK_RGB : LIGHT_RGB;
      const idleAlpha = dark ? DARK_IDLE_ALPHA : LIGHT_IDLE_ALPHA;
      const activeAlpha = ACTIVE_ALPHA;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const radiusSq = INFLUENCE_RADIUS * INFLUENCE_RADIUS;
      let needsNextFrame = false;

      // 1. Base Dot Grid (blue in Light Mode, white in Dark Mode)
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        let targetX = d.ox;
        let targetY = d.oy;
        let targetT = 0;

        if (pointerActive) {
          const dx = d.ox - pointerX;
          const dy = d.oy - pointerY;
          const distSq = dx * dx + dy * dy;

          if (distSq < radiusSq && distSq > 0.0001) {
            const dist = Math.sqrt(distSq);
            const strength = 1 - dist / INFLUENCE_RADIUS;
            const eased = strength * strength;
            const push = eased * MAX_DISPLACEMENT;
            targetX = d.ox + (dx / dist) * push;
            targetY = d.oy + (dy / dist) * push;
            targetT = eased;
          }
        }

        d.x += (targetX - d.x) * LERP_FACTOR;
        d.y += (targetY - d.y) * LERP_FACTOR;
        d.t += (targetT - d.t) * LERP_FACTOR;

        if (
          Math.abs(targetX - d.x) > 0.02 ||
          Math.abs(targetY - d.y) > 0.02 ||
          Math.abs(targetT - d.t) > 0.004
        ) {
          needsNextFrame = true;
        } else {
          d.x = targetX;
          d.y = targetY;
          d.t = targetT;
        }

        const a = idleAlpha + (activeAlpha - idleAlpha) * d.t;
        const radius = BASE_DOT_RADIUS + ACTIVE_DOT_BOOST * d.t;

        ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Identical Cursor Scatter Particles (Blue in Light Mode, White in Dark Mode)
      if (cursorParticles.length > 0) {
        needsNextFrame = true;
        const alive: CursorParticle[] = [];

        for (let i = 0; i < cursorParticles.length; i++) {
          const p = cursorParticles[i];
          p.life += 1;
          if (p.life >= p.maxLife) continue;

          p.x += p.vx;
          p.y += p.vy;
          p.vx *= 0.98;
          p.vy *= 0.98;

          const progress = p.life / p.maxLife;
          const fade =
            progress < 0.2
              ? progress / 0.2
              : Math.max(0, 1 - (progress - 0.2) / 0.8);

          ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(fade * p.alphaScale).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();

          alive.push(p);
        }
        cursorParticles = alive;
      }

      if (needsNextFrame) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const scheduleRender = () => {
      if (!inViewport) return;
      if (isStaticMode()) {
        stopLoop();
        drawStatic();
        return;
      }
      if (rafId === null) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const updatePointer = (clientX: number, clientY: number) => {
      if (isStaticMode()) return;
      const rect = container.getBoundingClientRect();
      pointerX = clientX - rect.left;
      pointerY = clientY - rect.top;
      pointerActive = true;
      spawnCursorCluster(pointerX, pointerY, performance.now());
      scheduleRender();
    };

    const clearPointer = () => {
      pointerActive = false;
      pointerX = -9999;
      pointerY = -9999;
      scheduleRender();
    };

    const onPointerMove = (e: PointerEvent) => {
      updatePointer(e.clientX, e.clientY);
    };

    const onTouchStartOrMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      updatePointer(touch.clientX, touch.clientY);
    };

    const forceRedraw = () => {
      if (isStaticMode()) {
        stopLoop();
        drawStatic();
      } else if (pointerActive || cursorParticles.length > 0) {
        scheduleRender();
      } else {
        drawStatic();
      }
    };
    redrawRef.current = forceRedraw;

    buildGrid();
    drawStatic();

    container.addEventListener("pointermove", onPointerMove, { passive: true });
    container.addEventListener("pointerleave", clearPointer, { passive: true });
    container.addEventListener("touchstart", onTouchStartOrMove, { passive: true });
    container.addEventListener("touchmove", onTouchStartOrMove, { passive: true });
    container.addEventListener("touchend", clearPointer, { passive: true });
    container.addEventListener("touchcancel", clearPointer, { passive: true });

    const resizeObserver = new ResizeObserver(() => {
      buildGrid();
      forceRedraw();
    });
    resizeObserver.observe(container);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        inViewport = entries[0]?.isIntersecting ?? true;
        if (!inViewport) {
          stopLoop();
        } else {
          scheduleRender();
        }
      },
      { threshold: 0.01 },
    );
    intersectionObserver.observe(container);

    const themeObserver = new MutationObserver(() => {
      forceRedraw();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const onMediaChange = () => {
      stopLoop();
      drawStatic();
    };
    reducedMotionQuery.addEventListener("change", onMediaChange);

    return () => {
      redrawRef.current = null;
      stopLoop();
      container.removeEventListener("pointermove", onPointerMove);
      container.removeEventListener("pointerleave", clearPointer);
      container.removeEventListener("touchstart", onTouchStartOrMove);
      container.removeEventListener("touchmove", onTouchStartOrMove);
      container.removeEventListener("touchend", clearPointer);
      container.removeEventListener("touchcancel", clearPointer);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      themeObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", onMediaChange);
    };
  }, [containerRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 h-full w-full"
    />
  );
}
