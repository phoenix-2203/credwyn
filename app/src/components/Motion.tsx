"use client";
// Small motion helpers. Both do nothing under prefers-reduced-motion.
import { useEffect, useRef, useState, type ReactNode } from "react";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Counts a live figure up from zero the first time it arrives. */
export function CountUp({ value, format, ms = 1100 }: { value: number | null; format: (n: number) => string; ms?: number }) {
  const [n, setN] = useState<number | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (value === null) return;
    if (started.current || reduced()) { setN(value); return; }
    started.current = true;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setN(value * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{n === null ? "…" : format(n)}</>;
}

/** Adds the class "in" to its wrapper the first time it scrolls into view. */
export function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setIn] = useState(false);
  useEffect(() => {
    if (reduced() || !("IntersectionObserver" in window)) { setIn(true); return; }
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setIn(true); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`${className}${inView ? " in" : ""}`}>{children}</div>;
}
